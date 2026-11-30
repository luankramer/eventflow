# Testes — EventFlow

O projeto tem **89 testes automatizados**, que rodam sozinhos no GitHub Actions a cada push (workflow [Testes](.github/workflows/testes.yml)):

| Conjunto | Arquivo | Testes | O que cobre |
|---|---|---|---|
| Funcionalidades da API | `api/tests/test_api.py` | 4 | Saúde, leitura pública × escrita protegida, login/logout/perfil, CRUD completo com upload |
| Segurança da API | `api/tests/test_seguranca.py` | 34 | Ataques simulados (ver [SEGURANCA.md](SEGURANCA.md)) |
| Administração e encerrados | `api/tests/test_admin.py` | 15 | Conta ADM, filtro de diretrizes, denúncias, ocultar, excluir, bloquear, palavras proibidas, eventos encerrados |
| Dados de exemplo | `api/tests/test_dados_exemplo.py` | 3 | Carga da demonstração, sem duplicar, conta de teste dona dos eventos |
| Telas do app (ponta a ponta) | `app/e2e/test_telas.py` | 20 | O app aberto num navegador em tamanho de celular, conversando com a API |
| Testes de erro do app | `app/e2e/test_erros.py` | 13 | Servidor fora do ar, erro interno (500), sessão vencida, conta bloqueada durante o uso, força bruta, formulário incompleto, dado recusado pela API, exclusão bloqueada, evento e página inexistentes |

A cobertura de código da API passa de **90%** (relatório completo no resumo de cada execução do workflow). O pipeline também audita as dependências (`pip-audit` e `npm audit`) e gera o APK (workflow [Gerar APK](.github/workflows/apk.yml)).

## Testes de erro

Além dos erros que a API devolve (401, 403, 404, 409, 413, 422 e 429, cobertos pelos testes da API), o arquivo `app/e2e/test_erros.py` provoca falhas de propósito no app e confere o que a pessoa vê:

| Situação | O que o app faz |
|---|---|
| Servidor fora do ar ou sem internet | Avisa "Não foi possível conectar ao servidor"; a tela não trava e volta a funcionar quando o servidor responde |
| Erro interno do servidor (500) | Avisa "O servidor teve um problema e não concluiu o pedido" |
| Login sem servidor | Avisa e mantém o botão Entrar ativo para tentar de novo |
| Sessão vencida (token expirado) | Volta ao login com "Sua sessão expirou" e apaga a sessão do aparelho |
| Conta bloqueada pelo ADM durante o uso | Volta ao login com "Sua conta foi bloqueada pelo administrador" |
| Várias senhas erradas | Mostra "Muitas tentativas de login" (bloqueio de 15 min) |
| Evento sem nome, categoria ou local | Diz o que falta e não perde o que já foi digitado |
| Local sem ponto no mapa | Pede para tocar no mapa e não salva |
| Latitude impossível (ex.: 95) | Mostra o motivo que a API deu e não salva |
| Excluir categoria usada por eventos | Explica que está em uso e não exclui |
| Evento ou página que não existe | Avisa "Evento não encontrado" ou volta para a lista |

Todos os testes também falham se a página tiver qualquer erro de JavaScript, ou seja, se o app "quebrar".

## Como rodar no computador

**API** (em SQLite, ou no PostgreSQL com `TEST_DATABASE_URL`):
```bash
cd api
pip install -r requirements-dev.txt
pytest -v --cov=app
```

**Telas do app:** suba a API com os dados de exemplo, compile o app e rode os testes.
```bash
cd api && DATABASE_URL=sqlite:///./e2e.db SEED_DEMO=true ADMIN_SENHA=senha-adm-dos-testes uvicorn app.main:app --port 8000
cd app && VITE_API_URL=http://localhost:8000 npx vite build && npx vite preview --port 4173
pip install pytest playwright && python -m playwright install chromium
pytest app/e2e -v   # telas + testes de erro
```

## Casos de teste por critério da avaliação

| Critério | Casos de teste |
|---|---|
| **1. Autenticação** | Tela de login com e-mail, senha, Entrar e logo · login errado mostra aviso · sessão continua depois de recarregar · Sair volta a visitante · tela protegida pede login e volta para ela · token falso, vencido ou sem assinatura é recusado · bloqueio após 5 senhas erradas |
| **2. Listagem de eventos** | Lista mostra os 4 eventos com nome, data, preço, categoria e imagem · busca "corrida" deixa só a Corrida Noturna 5K · busca com injeção de SQL não vaza dados |
| **3. Mapa** | Pinos aparecem no mapa · tocar no pino abre o painel com nome, data, preço e "Ver detalhes" · "Ver detalhes" abre o evento · eventos de exemplo têm local com latitude e longitude |
| **4. Detalhes e cadastro/edição** | Detalhe completo com "Como chegar" · CRUD de eventos pela API com upload de imagem e leitura de volta idêntica · só o dono vê Editar/Excluir e consegue alterar (403 para os outros) · upload recusa arquivo disfarçado e acima de 5 MB |
| **5. Categorias e locais** | Local do evento por busca: escolher um local cadastrado digitando, criar um novo com "Marcar no mapa" (endereço preenchido sozinho), conferência "já cadastrado / ainda não cadastrado" antes de salvar · Filtro da lista de locais · Lista de categorias · CRUD de categorias e locais · tocar no mapa preenche latitude e longitude · cor e coordenadas inválidas são recusadas · não exclui categoria/local em uso |
| **6. Perfil e logout** | Perfil mostra nome, e-mail e versão · Sair funciona |
| **7. API e integração** | Todas as telas acima rodam contra a API real com banco · testes da API passam no PostgreSQL 16 (o banco da produção) |
| **Extra: administração** | Usuário comum não abre a Administração (tela e API) · ADM vê denunciados e as denúncias · ocultar tira o evento do app e mostrar devolve · bloquear impede o login · palavra nova na lista passa a marcar eventos ("arma" não marca "armazém") |
| **Extra: encerrados** | Lista padrão só com os próximos · filtro Encerrados mostra os que passaram como "Indisponível" · detalhe com o aviso de evento encerrado |
| **8. APK** | Workflow "Gerar APK" compila o APK de release a cada mudança no app e anexa à Release |

## Problemas encontrados pelos testes de tela
- Trocando de filtro rápido, uma resposta antiga da API podia chegar depois da nova e mostrar a lista errada. Corrigido na versão 1.3: a tela só aceita a resposta do último pedido.

### Versão 1.2
Ao abrir o mapa direto pelo endereço (`/tabs/mapa`), o Leaflet iniciava antes de o estilo da tela carregar e o mapa ficava com 0 px de altura, com os pinos fora da área visível. Corrigido na versão 1.2 (posição e altura dos mapas definidas no próprio elemento).
