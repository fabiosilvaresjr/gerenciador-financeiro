import { HttpClient, HttpContext } from '@angular/common/http';
import { Injectable, OnDestroy, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import {
  Observable,
  catchError,
  finalize,
  firstValueFrom,
  map,
  of,
  shareReplay,
  throwError,
} from 'rxjs';
import { ErroApi } from '../erros/erro-api';
import { AVISO_GLOBAL } from '../erros/erros.interceptor';
import { DadosCadastro, DadosLogin, EstadoSessao, RespostaLogin, Usuario } from './modelos';
import { parametrosDeVolta } from './rota-de-volta';

/** Rotas de autenticação da API. O interceptor não põe o token nelas nem tenta renovar num 401. */
export const URL_AUTENTICACAO = '/api/auth/';

/**
 * Cabeçalho exigido pela API no /refresh e no /logout (item 20). Um site de fora não consegue
 * mandar um cabeçalho próprio para a nossa API sem CORS, então ele protege contra CSRF.
 */
export const CABECALHO_FINANCAS = 'X-Financas';

const CANAL_DA_SESSAO = 'financas-sessao';
const MENSAGEM_SAIU = 'saiu';

export const AVISO_CADASTRO_FEITO = 'Cadastro feito. Entre com o seu usuário e a sua senha.';
export const AVISO_SESSAO_EXPIRADA = 'Sua sessão expirou. Entre de novo.';
export const AVISO_SAIU_EM_OUTRA_ABA = 'Você saiu em outra aba.';

/**
 * A sessão do usuário no front.
 *
 * O access token (validade de 15 min) fica SÓ EM MEMÓRIA, num signal: nada vai para o
 * localStorage nem para o sessionStorage, onde um script malicioso (XSS) conseguiria lê-lo.
 * Por isso, ao recarregar a página ele some, e o app pede outro ao /refresh. O refresh token fica
 * num cookie HttpOnly, que o JavaScript não lê e o navegador manda sozinho para /api/auth.
 */
@Injectable({ providedIn: 'root' })
export class AutenticacaoService implements OnDestroy {
  private readonly http = inject(HttpClient);
  private readonly roteador = inject(Router);

  private readonly tokenAtual = signal<string | null>(null);
  private readonly usuarioAtual = signal<Usuario | null>(null);
  private readonly estadoAtual = signal<EstadoSessao>('verificando');
  private readonly avisoAtual = signal<string | null>(null);

  readonly usuario = this.usuarioAtual.asReadonly();
  readonly estado = this.estadoAtual.asReadonly();
  readonly autenticado = computed(() => this.estadoAtual() === 'autenticado');
  /** Recado para a tela de login ("Cadastro feito", "Sua sessão expirou"...). */
  readonly aviso = this.avisoAtual.asReadonly();

  // O /refresh feito ao abrir o app. Guardado para que todos (inicialização e guards) esperem o
  // mesmo resultado, em vez de cada um fazer o seu.
  private verificacao: Promise<void> | null = null;

  // A renovação em andamento. Enquanto existe, quem pedir uma renovação recebe esta mesma (uma
  // requisição só, mesmo com várias requisições recebendo 401 ao mesmo tempo). Quando termina,
  // volta a ser null, e a próxima renovação faz um /refresh novo.
  private renovacaoEmAndamento: Observable<string> | null = null;

  // Avisa as outras abas quando o usuário sai. Funciona sem HTTPS (o Web Locks não funciona).
  private readonly canal =
    typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel(CANAL_DA_SESSAO);

  constructor() {
    if (this.canal) {
      this.canal.onmessage = (evento: MessageEvent) => {
        if (evento.data === MENSAGEM_SAIU) {
          this.saiuEmOutraAba();
        }
      };
    }
  }

  ngOnDestroy(): void {
    this.canal?.close();
  }

  token(): string | null {
    return this.tokenAtual();
  }

  avisar(texto: string | null): void {
    this.avisoAtual.set(texto);
  }

  /**
   * Ao abrir ou recarregar a página: tenta recuperar a sessão pelo cookie. Nunca falha (a
   * inicialização do app não pode quebrar):
   * - 200 → autenticado;
   * - 401 (sem cookie, vencido, revogado) → anônimo, sem recado;
   * - sem conexão, 5xx → anônimo, com o recado de servidor fora do ar para a tela de login.
   * Chamado pela inicialização (app.config.ts) e pelos guards; o /refresh é feito uma vez só.
   */
  restaurarSessao(): Promise<void> {
    this.verificacao ??= firstValueFrom(this.pedirRefresh()).then(
      (resposta) => this.iniciarSessao(resposta),
      (erro: unknown) => {
        this.encerrarLocal();
        if (erro instanceof ErroApi && erro.status !== 401) {
          this.avisoAtual.set(erro.mensagem);
        }
      },
    );
    return this.verificacao;
  }

  login(dados: DadosLogin): Observable<void> {
    return this.http
      .post<RespostaLogin>(`${URL_AUTENTICACAO}login`, dados)
      .pipe(map((resposta) => this.iniciarSessao(resposta)));
  }

  /** Só cadastra: o usuário entra depois, pela tela de login. */
  cadastrar(dados: DadosCadastro): Observable<void> {
    return this.http.post<unknown>(`${URL_AUTENTICACAO}register`, dados).pipe(map(() => undefined));
  }

  /**
   * Pede um access token novo ao /refresh (usado pelo interceptor quando a API responde 401).
   *
   * Uma renovação de cada vez: se já há uma em andamento, devolve a mesma. Se o /refresh responder
   * 401 (sessão vencida ou revogada), encerra a sessão e leva ao login; o erro segue para quem
   * esperava (nenhuma requisição fica pendurada). Sem conexão, a sessão continua: o cookie pode
   * estar válido, e a próxima ação tenta de novo.
   */
  renovar(): Observable<string> {
    this.renovacaoEmAndamento ??= this.pedirRefresh().pipe(
      map((resposta) => {
        this.iniciarSessao(resposta);
        return resposta.token;
      }),
      catchError((erro: unknown) => {
        if (erro instanceof ErroApi && erro.status === 401) {
          this.sessaoExpirada();
        }
        return throwError(() => erro);
      }),
      finalize(() => (this.renovacaoEmAndamento = null)),
      // Compartilha uma execução (um /refresh) entre todos os que se inscreverem.
      shareReplay(1),
    );
    return this.renovacaoEmAndamento;
  }

  /**
   * Sair: a API revoga a sessão e apaga o cookie. O token sai da memória mesmo se a chamada
   * falhar (sem conexão, 500), e as outras abas são avisadas.
   */
  sair(): Observable<void> {
    return this.http
      .post<void>(`${URL_AUTENTICACAO}logout`, null, {
        headers: { [CABECALHO_FINANCAS]: '1' },
        context: new HttpContext().set(AVISO_GLOBAL, false),
      })
      .pipe(
        map(() => undefined),
        catchError(() => of(undefined)),
        finalize(() => {
          this.encerrarLocal();
          this.canal?.postMessage(MENSAGEM_SAIU);
          void this.roteador.navigate(['/login']);
        }),
      );
  }

  /**
   * A sessão acabou no meio do uso (o /refresh ou a requisição repetida deram 401): volta ao
   * login, guardando a rota atual. Vale uma vez só: com várias requisições falhando juntas, só a
   * primeira chamada encontra a sessão ainda aberta.
   */
  sessaoExpirada(): void {
    if (this.estadoAtual() !== 'autenticado') {
      return;
    }
    this.encerrarLocal();
    this.avisoAtual.set(AVISO_SESSAO_EXPIRADA);
    void this.roteador.navigate(['/login'], {
      queryParams: parametrosDeVolta(this.roteador.url),
    });
  }

  private saiuEmOutraAba(): void {
    if (this.estadoAtual() !== 'autenticado') {
      return;
    }
    this.encerrarLocal();
    this.avisoAtual.set(AVISO_SAIU_EM_OUTRA_ABA);
    void this.roteador.navigate(['/login']);
  }

  // Sem corpo: o refresh token vai no cookie. Sem aviso geral: quem chama trata o erro.
  private pedirRefresh(): Observable<RespostaLogin> {
    return this.http.post<RespostaLogin>(`${URL_AUTENTICACAO}refresh`, null, {
      headers: { [CABECALHO_FINANCAS]: '1' },
      context: new HttpContext().set(AVISO_GLOBAL, false),
    });
  }

  private iniciarSessao(resposta: RespostaLogin): void {
    this.tokenAtual.set(resposta.token);
    this.usuarioAtual.set({ id: resposta.id, username: resposta.username, email: resposta.email });
    this.estadoAtual.set('autenticado');
    this.avisoAtual.set(null);
  }

  private encerrarLocal(): void {
    this.tokenAtual.set(null);
    this.usuarioAtual.set(null);
    this.estadoAtual.set('anonimo');
  }
}
