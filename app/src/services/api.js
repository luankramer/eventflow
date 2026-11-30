// Cliente da API do EventFlow. Todas as telas falam com o servidor por aqui.
import { sessao } from './sessao'

export const API_URL = (import.meta.env.VITE_API_URL || 'http://localhost:8000').replace(/\/+$/, '')

const TIMEOUT_MS = 90000 // o servidor gratuito (Render) pode levar até ~1 min para "acordar"

let aoPerderSessao = () => {}
export function definirAoPerderSessao(callback) {
  aoPerderSessao = callback
}

export class ErroApi extends Error {
  constructor(mensagem, status = 0) {
    super(mensagem)
    this.status = status
  }
}

function mensagemDoErro(corpo, status) {
  const detalhe = corpo?.detail
  if (typeof detalhe === 'string') return detalhe
  if (Array.isArray(detalhe) && detalhe.length) {
    // erros de validação do FastAPI
    return detalhe
      .map((e) => {
        const campo = Array.isArray(e.loc) ? e.loc[e.loc.length - 1] : ''
        return campo && campo !== 'body' ? `${campo}: ${e.msg}` : e.msg
      })
      .join('\n')
  }
  if (status >= 500) return 'O servidor teve um problema e não concluiu o pedido. Tente de novo em instantes.'
  if (status === 404) return 'Não encontrado. Pode ter sido excluído; atualize a tela.'
  return `Erro ${status} ao falar com o servidor.`
}

async function requisicao(metodo, caminho, { corpo, formData } = {}) {
  const headers = {}
  if (sessao.token) headers.Authorization = `Bearer ${sessao.token}`
  let body
  if (formData) {
    body = formData // o navegador define o Content-Type com o boundary
  } else if (corpo !== undefined) {
    headers['Content-Type'] = 'application/json'
    body = JSON.stringify(corpo)
  }

  const controle = new AbortController()
  const timer = setTimeout(() => controle.abort(), TIMEOUT_MS)
  let resposta
  try {
    resposta = await fetch(`${API_URL}${caminho}`, { method: metodo, headers, body, signal: controle.signal })
  } catch {
    throw new ErroApi('Não foi possível conectar ao servidor. Verifique a internet e tente de novo em alguns segundos.')
  } finally {
    clearTimeout(timer)
  }

  if (resposta.status === 204) return null
  let dados = null
  try {
    dados = await resposta.json()
  } catch {
    dados = null
  }

  if (!resposta.ok) {
    if (resposta.status === 401 && sessao.token) aoPerderSessao('expirou')
    // conta bloqueada pelo ADM: encerra a sessão salva no aparelho
    if (resposta.status === 403 && dados?.detail === 'Conta bloqueada pelo administrador.' && sessao.token) aoPerderSessao('bloqueada')
    throw new ErroApi(mensagemDoErro(dados, resposta.status), resposta.status)
  }
  return dados
}

const montarQuery = (params = {}) => {
  const q = new URLSearchParams()
  Object.entries(params).forEach(([k, v]) => {
    if (v !== null && v !== undefined && v !== '') q.append(k, v)
  })
  const s = q.toString()
  return s ? `?${s}` : ''
}

export const api = {
  // Autenticação
  login: (email, senha) => requisicao('POST', '/auth/login', { corpo: { email, senha } }),
  registrar: (nome, email, senha) => requisicao('POST', '/auth/registro', { corpo: { nome, email, senha } }),
  eu: () => requisicao('GET', '/auth/me'),
  logout: () => requisicao('POST', '/auth/logout'),

  // Eventos
  eventos: (params) => requisicao('GET', `/eventos${montarQuery(params)}`),
  evento: (id) => requisicao('GET', `/eventos/${id}`),
  criarEvento: (dados) => requisicao('POST', '/eventos', { corpo: dados }),
  editarEvento: (id, dados) => requisicao('PUT', `/eventos/${id}`, { corpo: dados }),
  excluirEvento: (id) => requisicao('DELETE', `/eventos/${id}`),
  denunciarEvento: (id, motivo, detalhe) => requisicao('POST', `/eventos/${id}/denuncias`, { corpo: { motivo, detalhe } }),

  // Categorias
  categorias: () => requisicao('GET', '/categorias'),
  categoria: (id) => requisicao('GET', `/categorias/${id}`),
  criarCategoria: (dados) => requisicao('POST', '/categorias', { corpo: dados }),
  editarCategoria: (id, dados) => requisicao('PUT', `/categorias/${id}`, { corpo: dados }),
  excluirCategoria: (id) => requisicao('DELETE', `/categorias/${id}`),

  // Locais
  locais: () => requisicao('GET', '/locais'),
  local: (id) => requisicao('GET', `/locais/${id}`),
  criarLocal: (dados) => requisicao('POST', '/locais', { corpo: dados }),
  editarLocal: (id, dados) => requisicao('PUT', `/locais/${id}`, { corpo: dados }),
  excluirLocal: (id) => requisicao('DELETE', `/locais/${id}`),

  // Administração (só a conta ADM)
  admin: {
    resumo: () => requisicao('GET', '/admin/resumo'),
    eventos: (filtro, busca) => requisicao('GET', `/admin/eventos${montarQuery({ filtro, busca })}`),
    ocultar: (id, oculto) => requisicao('PUT', `/admin/eventos/${id}/ocultar`, { corpo: { oculto } }),
    excluir: (id) => requisicao('DELETE', `/admin/eventos/${id}`),
    denuncias: (id) => requisicao('GET', `/admin/eventos/${id}/denuncias`),
    descartarDenuncias: (id) => requisicao('DELETE', `/admin/eventos/${id}/denuncias`),
    palavras: () => requisicao('GET', '/admin/palavras'),
    adicionarPalavra: (termo) => requisicao('POST', '/admin/palavras', { corpo: { termo } }),
    removerPalavra: (id) => requisicao('DELETE', `/admin/palavras/${id}`),
    usuarios: () => requisicao('GET', '/admin/usuarios'),
    bloquear: (id, bloqueado) => requisicao('PUT', `/admin/usuarios/${id}/bloqueio`, { corpo: { bloqueado } }),
  },

  // Upload de imagem
  enviarImagem: (blob, nomeArquivo) => {
    const form = new FormData()
    form.append('arquivo', blob, nomeArquivo)
    return requisicao('POST', '/upload', { formData: form })
  },
}
