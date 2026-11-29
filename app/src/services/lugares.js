// Busca de lugares para o cadastro de evento: o usuário digita e escolhe na lista.
//
// 1. Google Places (Autocomplete da Places API New, pela mesma chave do Google Maps).
// 2. Se o Google não estiver disponível (sem chave, chave recusada ou cota diária esgotada),
//    usa o Photon, busca gratuita sobre os dados do OpenStreetMap.
// A busca é puxada para perto de Rio Branco, mas aceita qualquer lugar.
import { reactive } from 'vue'
import { CENTRO_PADRAO, obterGoogle } from './mapa'

const RAIO_PREFERIDO_M = 30000
let googleIndisponivel = false
let tokenSessao = null // o Google agrupa as buscas de uma escolha numa "sessão"

export const normalizar = (t) =>
  (t || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim()

/** Distância em metros entre dois pontos (para não cadastrar o mesmo lugar duas vezes). */
export function distanciaMetros(a, b) {
  const rad = (g) => (g * Math.PI) / 180
  const dLat = rad(b.latitude - a.latitude)
  const dLng = rad(b.longitude - a.longitude)
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.latitude)) * Math.cos(rad(b.latitude)) * Math.sin(dLng / 2) ** 2
  return 6371000 * 2 * Math.asin(Math.sqrt(h))
}

/**
 * Sugestões para o texto digitado.
 * Devolve { fonte: 'google' | 'osm', itens: [{ id, nome, endereco, ref }] }.
 */
export async function buscarLugares(texto) {
  const termo = (texto || '').trim()
  if (termo.length < 3) return { fonte: null, itens: [] }
  if (!googleIndisponivel) {
    try {
      const itens = await buscarNoGoogle(termo)
      if (itens) return { fonte: 'google', itens }
    } catch {
      googleIndisponivel = true // cota esgotada ou API não liberada: segue no OpenStreetMap
    }
  }
  return { fonte: 'osm', itens: await buscarNoOsm(termo) }
}

/** Coordenadas e endereço do lugar escolhido: { nome, endereco, latitude, longitude }. */
export async function detalharLugar(item) {
  if (item.fonte === 'osm') return item.ref
  const lugar = item.ref.toPlace()
  await lugar.fetchFields({ fields: ['displayName', 'formattedAddress', 'location'] })
  tokenSessao = null // a sessão termina quando um lugar é escolhido
  return {
    nome: lugar.displayName || item.nome,
    endereco: lugar.formattedAddress || item.endereco || null,
    latitude: lugar.location.lat(),
    longitude: lugar.location.lng(),
  }
}

async function buscarNoGoogle(termo) {
  const google = await obterGoogle()
  if (!google?.maps?.importLibrary) return null
  const { AutocompleteSessionToken, AutocompleteSuggestion } = await google.maps.importLibrary('places')
  tokenSessao ||= new AutocompleteSessionToken()
  const { suggestions } = await AutocompleteSuggestion.fetchAutocompleteSuggestions({
    input: termo,
    sessionToken: tokenSessao,
    language: 'pt-BR',
    region: 'br',
    locationBias: { center: { lat: CENTRO_PADRAO[0], lng: CENTRO_PADRAO[1] }, radius: RAIO_PREFERIDO_M },
  })
  return suggestions
    .filter((s) => s.placePrediction)
    .slice(0, 5)
    .map((s) => {
      const p = s.placePrediction
      return {
        id: `g-${p.placeId}`,
        fonte: 'google',
        nome: p.mainText?.text || p.text?.text || termo,
        endereco: p.secondaryText?.text || '',
        ref: p,
      }
    })
}

async function buscarNoOsm(termo) {
  const params = new URLSearchParams({ q: termo, lat: CENTRO_PADRAO[0], lon: CENTRO_PADRAO[1], limit: '5' })
  const resposta = await fetch(`https://photon.komoot.io/api/?${params}`)
  if (!resposta.ok) throw new Error('A busca de lugares não respondeu. Marque o local no mapa.')
  const dados = await resposta.json()
  return (dados.features || []).map((f, i) => {
    const p = f.properties || {}
    const endereco = [p.street && [p.street, p.housenumber].filter(Boolean).join(', '), p.district, p.city, p.state]
      .filter(Boolean)
      .join(' · ')
    const nome = p.name || p.street || p.city || termo
    return {
      id: `o-${p.osm_type || ''}${p.osm_id || i}`,
      fonte: 'osm',
      nome,
      endereco,
      ref: { nome, endereco: endereco || null, latitude: f.geometry.coordinates[1], longitude: f.geometry.coordinates[0] },
    }
  })
}

// ---------------------------------------------------------------- endereço de um ponto
// Ao tocar no mapa, o app descobre o endereço daquele ponto (geocodificação reversa):
// primeiro pelo Google (Geocoder, mesma chave do mapa); sem Google, pelo Photon/OpenStreetMap.
let geocoderIndisponivel = false

/** Endereço legível do ponto: { endereco, nome } (nome = estabelecimento ou rua, quando houver), ou null. */
export async function enderecoDoPonto(lat, lng) {
  if (!geocoderIndisponivel) {
    try {
      const r = await enderecoNoGoogle(lat, lng)
      if (r) return r
    } catch {
      geocoderIndisponivel = true
    }
  }
  try {
    return await enderecoNoOsm(lat, lng)
  } catch {
    return null
  }
}

async function enderecoNoGoogle(lat, lng) {
  const google = await obterGoogle()
  if (!google?.maps?.importLibrary) return null
  const { Geocoder } = await google.maps.importLibrary('geocoding')
  const { results } = await new Geocoder().geocode({ location: { lat, lng }, language: 'pt-BR', region: 'br' })
  const melhor = results?.[0]
  if (!melhor) return null
  const rua = melhor.address_components?.find((c) => c.types.includes('route'))?.long_name
  return { endereco: melhor.formatted_address.replace(/, Brazil$|, Brasil$/, ''), nome: rua || null }
}

async function enderecoNoOsm(lat, lng) {
  const resposta = await fetch(`https://photon.komoot.io/reverse?lat=${lat}&lon=${lng}&limit=1`)
  if (!resposta.ok) return null
  const p = (await resposta.json()).features?.[0]?.properties
  if (!p) return null
  const rua = p.street && [p.street, p.housenumber].filter(Boolean).join(', ')
  const partes = [rua, p.district || p.locality, p.city, p.state].filter(Boolean)
  // um ponto de interesse (praça, escola...) vem com "name"; uma rua vem como "street"
  const nome = p.name && p.name !== p.street ? p.name : p.street || null
  return partes.length ? { endereco: [...new Set(partes)].join(' - '), nome } : null
}

/**
 * Preenche o endereço de um formulário quando o ponto muda.
 * Não apaga o que a pessoa digitou à mão; só substitui o que o próprio app preencheu.
 */
export function enderecoAutomatico(form, campoNome = 'nome') {
  let ultimoAutomatico = ''
  let pedidoAtual = 0
  const estado = reactive({ buscando: false })
  return {
    estado,
    async atualizar(lat, lng) {
      const pedido = ++pedidoAtual
      estado.buscando = true
      const r = await enderecoDoPonto(lat, lng)
      if (pedido !== pedidoAtual) return
      estado.buscando = false
      if (!r) return
      const atual = (form.endereco || '').trim()
      if (!atual || atual === ultimoAutomatico) {
        form.endereco = r.endereco
        ultimoAutomatico = r.endereco
      }
      if (!(form[campoNome] || '').trim() && r.nome) form[campoNome] = r.nome
    },
  }
}
