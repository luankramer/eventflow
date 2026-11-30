"""Testes de erro: o que a pessoa vê quando algo dá errado.

Cada teste provoca uma falha de propósito (servidor fora do ar, erro interno, sessão vencida,
conta bloqueada, formulário incompleto, dado recusado pela API) e confere que o app mostra uma
mensagem clara, não trava e não perde o que a pessoa estava fazendo.
Precisa da API e do app rodando, como os testes de tela (ver TESTES.md).
"""
import json
import os
import urllib.request

import pytest
from playwright.sync_api import expect, sync_playwright

API = os.getenv("API_URL", "http://localhost:8000")
APP = os.getenv("APP_URL", "http://localhost:4173")
SENHA_ADM = os.getenv("E2E_ADMIN_SENHA", "senha-adm-dos-testes")


@pytest.fixture(scope="module")
def navegador():
    with sync_playwright() as p:
        b = p.chromium.launch(executable_path=os.getenv("CHROME_PATH") or None, args=["--no-sandbox"])
        yield b
        b.close()


@pytest.fixture
def pagina(navegador):
    ctx = navegador.new_context(viewport={"width": 390, "height": 844}, is_mobile=True, has_touch=True)
    pg = ctx.new_page()
    erros = []
    pg.on("pageerror", lambda e: erros.append(str(e)))
    pg.route("https://photon.komoot.io/**", lambda r: r.fulfill(status=200, content_type="application/json", body='{"features":[]}'))
    yield pg
    ctx.close()
    assert not erros, f"o app travou com erro de JavaScript: {erros}"  # nenhum teste pode quebrar a página


def aviso(pg, texto):
    """Espera um aviso (toast) com o texto, ou começando por ele."""
    pg.wait_for_function(
        "t => [...document.querySelectorAll('ion-toast')].some(x => (x.message || '').startsWith(t))", arg=texto, timeout=10000
    )


def _post(rota, corpo, token=None):
    cab = {"Content-Type": "application/json"}
    if token:
        cab["Authorization"] = f"Bearer {token}"
    try:
        r = urllib.request.urlopen(urllib.request.Request(API + rota, data=json.dumps(corpo).encode(), headers=cab))
        return r.status, json.loads(r.read() or b"null")
    except urllib.error.HTTPError as e:
        return e.code, None


def _put(rota, corpo, token):
    req = urllib.request.Request(API + rota, data=json.dumps(corpo).encode(), method="PUT",
                                 headers={"Content-Type": "application/json", "Authorization": f"Bearer {token}"})
    return urllib.request.urlopen(req).status


def entrar(pg, email="teste@eventflow.com", senha="123456"):
    pg.goto(APP + "/login")
    pg.locator("ion-input").nth(0).locator("input").fill(email)
    pg.locator("ion-input").nth(1).locator("input").fill(senha)
    pg.locator("form ion-button.botao-grande").click()
    pg.wait_for_url(lambda u: "/login" not in u)


# ---------- Servidor ----------
def test_servidor_fora_do_ar_mostra_aviso_de_conexao(pagina):
    pagina.route(API + "/**", lambda r: r.abort("connectionrefused"))
    pagina.goto(APP + "/tabs/eventos")
    aviso(pagina, "Não foi possível conectar ao servidor")
    expect(pagina.locator(".ingresso")).to_have_count(0)


def test_servidor_volta_e_a_lista_carrega_ao_puxar_para_atualizar(pagina):
    pagina.route(API + "/**", lambda r: r.abort("connectionrefused"))
    pagina.goto(APP + "/tabs/eventos")
    aviso(pagina, "Não foi possível conectar ao servidor")
    pagina.unroute(API + "/**")
    pagina.reload()
    expect(pagina.locator(".ingresso").first).to_be_visible()


def test_erro_interno_do_servidor_mostra_mensagem_clara(pagina):
    pagina.route(API + "/eventos?*", lambda r: r.fulfill(status=500, content_type="application/json", body='{"detail": null}'))
    pagina.goto(APP + "/tabs/eventos")
    aviso(pagina, "O servidor teve um problema")


def test_login_sem_servidor_nao_trava_a_tela(pagina):
    pagina.goto(APP + "/login")
    pagina.route(API + "/auth/login", lambda r: r.abort("connectionrefused"))
    pagina.locator("ion-input").nth(0).locator("input").fill("teste@eventflow.com")
    pagina.locator("ion-input").nth(1).locator("input").fill("123456")
    pagina.locator("form ion-button.botao-grande").click()
    aviso(pagina, "Não foi possível conectar ao servidor")
    expect(pagina.locator("form ion-button.botao-grande")).to_be_enabled()  # dá para tentar de novo
    assert "/login" in pagina.url


# ---------- Sessão ----------
def test_sessao_vencida_volta_ao_login_com_aviso(pagina):
    entrar(pagina)
    pagina.route(API + "/auth/me", lambda r: r.fulfill(status=401, content_type="application/json", body='{"detail": "Token inválido ou expirado."}'))
    pagina.goto(APP + "/tabs/perfil")
    pagina.wait_for_url(lambda u: "/login" in u, timeout=10000)
    aviso(pagina, "Sua sessão expirou")
    assert pagina.evaluate("Object.keys(localStorage).filter(k => k.includes('eventflow.sessao')).length") == 0


def test_conta_bloqueada_durante_o_uso_sai_com_o_motivo(pagina):
    _post("/auth/registro", {"nome": "Vai Ser Bloqueada", "email": "bloqueio-uso@teste.com", "senha": "segredo1"})
    entrar(pagina, "bloqueio-uso@teste.com", "segredo1")
    adm = _post("/auth/login", {"email": "admin@eventflow.com", "senha": SENHA_ADM})[1]["access_token"]
    uid = _post("/auth/login", {"email": "bloqueio-uso@teste.com", "senha": "segredo1"})[1]["usuario"]["id"]
    assert _put(f"/admin/usuarios/{uid}/bloqueio", {"bloqueado": True}, adm) == 200
    try:
        pagina.goto(APP + "/categorias/nova")
        pagina.locator("ion-input").first.locator("input").fill("Categoria de quem foi bloqueado")
        pagina.locator("ion-footer ion-button, form ion-button.botao-grande").first.click()
        pagina.wait_for_url(lambda u: "/login" in u, timeout=10000)
        aviso(pagina, "Sua conta foi bloqueada pelo administrador")
    finally:
        _put(f"/admin/usuarios/{uid}/bloqueio", {"bloqueado": False}, adm)


def test_senha_errada_varias_vezes_mostra_o_bloqueio_temporario(pagina):
    _post("/auth/registro", {"nome": "Esquecida", "email": "esquecida@teste.com", "senha": "segredo1"})
    pagina.goto(APP + "/login")
    pagina.locator("ion-input").nth(0).locator("input").fill("esquecida@teste.com")
    for i in range(6):
        pagina.locator("ion-input").nth(1).locator("input").fill(f"errada{i}")
        pagina.locator("form ion-button.botao-grande").click()
        pagina.wait_for_timeout(350)
    aviso(pagina, "Muitas tentativas de login")


# ---------- Formulários ----------
def test_evento_sem_campos_obrigatorios_avisa_o_que_falta(pagina):
    entrar(pagina)
    pagina.goto(APP + "/eventos/novo")
    salvar = pagina.locator("ion-footer ion-button.botao-grande")
    salvar.click()
    aviso(pagina, "Informe o nome do evento")
    pagina.locator("ion-input").first.locator("input").fill("Evento incompleto")
    salvar.click()
    aviso(pagina, "Selecione uma categoria")
    pagina.locator(".tipo").first.click()
    salvar.click()
    aviso(pagina, "Selecione um local")
    assert pagina.url.endswith("/eventos/novo")  # continua no formulário, sem perder o que foi digitado
    expect(pagina.locator("ion-input").first.locator("input")).to_have_value("Evento incompleto")


def test_local_sem_ponto_no_mapa_nao_e_salvo(pagina):
    entrar(pagina)
    pagina.goto(APP + "/eventos/novo")
    pagina.locator(".busca-local ion-searchbar input").fill("Lugar sem ponto")
    pagina.locator(".opcao-mapa").click()
    expect(pagina.locator("ion-modal .mapa-seletor")).to_be_visible()
    pagina.locator("ion-modal .cadastrar-do-mapa").click()
    aviso(pagina, "Toque no mapa para marcar onde fica o local")
    with urllib.request.urlopen(API + "/locais") as r:
        assert "Lugar sem ponto" not in [l["nome"] for l in json.load(r)]


def test_api_recusa_dado_invalido_e_o_app_mostra_o_motivo(pagina):
    entrar(pagina)
    pagina.goto(APP + "/locais/novo")
    expect(pagina.locator(".mapa-seletor")).to_be_visible()
    pagina.locator("ion-input").first.locator("input").fill("Coordenada impossível")
    pagina.locator("#lat input").fill("95")  # latitude só vai até 90
    pagina.locator("#lng input").fill("-67.8")
    pagina.locator("ion-footer ion-button.botao-grande, form ion-button.botao-grande").first.click()
    pagina.wait_for_function(
        "() => [...document.querySelectorAll('ion-toast')].some(x => /latitude|-90 e 90|inv[aá]lid/i.test(x.message || ''))", timeout=10000
    )
    with urllib.request.urlopen(API + "/locais") as r:
        assert "Coordenada impossível" not in [l["nome"] for l in json.load(r)]


def test_excluir_categoria_em_uso_mostra_por_que_nao_pode(pagina):
    entrar(pagina)
    pagina.goto(APP + "/categorias")
    pagina.get_by_text("Música", exact=True).first.click()
    pagina.wait_for_url(lambda u: "/editar" in u)
    pagina.locator("ion-button", has_text="Excluir").click()
    pagina.locator("ion-alert button", has_text="Excluir").click()
    pagina.wait_for_function(
        "() => [...document.querySelectorAll('ion-toast')].some(x => /evento/i.test(x.message || '') && /(uso|exclu)/i.test(x.message || ''))",
        timeout=10000,
    )
    with urllib.request.urlopen(API + "/categorias") as r:
        assert "Música" in [c["nome"] for c in json.load(r)]


# ---------- Endereços inexistentes ----------
def test_evento_inexistente_mostra_aviso_sem_travar(pagina):
    pagina.goto(APP + "/eventos/999999")
    aviso(pagina, "Evento não encontrado")


def test_pagina_inexistente_leva_para_os_eventos(pagina):
    pagina.goto(APP + "/pagina-que-nao-existe")
    pagina.wait_for_url(lambda u: u.split("?")[0].endswith("/tabs/eventos"), timeout=10000)
