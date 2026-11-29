<template>
  <div class="busca-local">
    <!-- Local já escolhido -->
    <div v-if="selecionado && !buscando" class="escolhido cartao">
      <div class="escolhido-icone"><ion-icon :icon="location" /></div>
      <div class="escolhido-texto">
        <strong>{{ selecionado.nome }}</strong>
        <span v-if="selecionado.endereco">{{ selecionado.endereco }}</span>
      </div>
      <ion-button fill="clear" size="small" class="trocar" @click="abrirBusca">Trocar</ion-button>
    </div>

    <!-- Busca -->
    <template v-else>
      <ion-searchbar
        ref="campo"
        v-model="texto"
        class="campo-busca"
        placeholder="Digite o local (ex.: UniNorte, Arena da Floresta)"
        :debounce="0"
        show-cancel-button="never"
        @ionInput="aoDigitar"
        @ionClear="limpar"
      />

      <div class="resultados cartao">
        <p v-if="cadastrados.length" class="grupo">Locais cadastrados</p>
        <button v-for="l in cadastrados" :key="`c-${l.id}`" type="button" class="opcao opcao-cadastrado" @click="escolherCadastrado(l)">
          <ion-icon :icon="bookmarkOutline" />
          <span class="opcao-texto"><strong>{{ l.nome }}</strong><small v-if="l.endereco">{{ l.endereco }}</small></span>
        </button>

        <template v-if="texto.trim().length >= 3">
          <p class="grupo">
            {{ fonte === 'osm' ? 'Sugestões do OpenStreetMap' : 'Sugestões do Google' }}
            <ion-spinner v-if="carregando" name="dots" />
          </p>
          <button
            v-for="s in sugestoes"
            :key="s.id"
            type="button"
            class="opcao opcao-sugestao"
            :disabled="salvando"
            @click="escolherSugestao(s)"
          >
            <ion-icon :icon="locationOutline" />
            <span class="opcao-texto"><strong>{{ s.nome }}</strong><small v-if="s.endereco">{{ s.endereco }}</small></span>
          </button>
          <p v-if="!carregando && !sugestoes.length" class="vazio">{{ erroBusca || 'Nenhum lugar encontrado com esse nome.' }}</p>
        </template>
        <p v-else-if="!cadastrados.length" class="vazio">Digite pelo menos 3 letras para buscar.</p>

        <button type="button" class="opcao opcao-mapa" @click="abrirMapa">
          <ion-icon :icon="mapOutline" />
          <span class="opcao-texto"><strong>Não encontrou? Marcar no mapa</strong><small>Toque no ponto exato do local</small></span>
        </button>
      </div>
      <ion-button v-if="selecionado" fill="clear" size="small" color="medium" @click="buscando = false">Manter {{ selecionado.nome }}</ion-button>
    </template>

    <!-- Marcar no mapa -->
    <ion-modal :is-open="mapaAberto" class="janela-mapa" @didPresent="seletor?.iniciar()" @didDismiss="mapaAberto = false">
      <ion-header class="ion-no-border">
        <ion-toolbar>
          <ion-buttons slot="start"><ion-button @click="mapaAberto = false">Cancelar</ion-button></ion-buttons>
          <ion-title>Marcar no mapa</ion-title>
        </ion-toolbar>
      </ion-header>
      <ion-content class="ion-padding">
        <div class="formulario-mapa">
          <div>
            <label class="rotulo" for="nome-novo-local">Nome do local *</label>
            <ion-input id="nome-novo-local" v-model="novo.nome" fill="outline" placeholder="Ex.: Quadra do bairro" :maxlength="120" />
          </div>
          <div>
            <div class="rotulo-linha">
              <span class="rotulo">Posição *</span>
              <ion-button size="small" fill="clear" :disabled="localizando" @click="minhaLocalizacao">
                <ion-spinner v-if="localizando" name="crescent" />
                <template v-else><ion-icon slot="start" :icon="locateOutline" /> Minha localização</template>
              </ion-button>
            </div>
            <MapaSeletor ref="seletor" :latitude="novo.latitude" :longitude="novo.longitude" :altura="300" @mudar="marcarPonto" />
          </div>
          <div>
            <label class="rotulo" for="endereco-novo-local">Endereço <span class="leve">(preenchido pelo mapa)</span></label>
            <ion-input
              id="endereco-novo-local"
              v-model="novo.endereco"
              fill="outline"
              :placeholder="buscaEndereco.estado.buscando ? 'Buscando o endereço…' : 'Toque no mapa para preencher'"
              :maxlength="255"
            />
            <p class="ajuda">Aparece nos detalhes do evento para quem vai. Pode corrigir se precisar.</p>
          </div>
          <ion-button expand="block" class="botao-grande usar-local" :disabled="salvando" @click="salvarDoMapa">
            <ion-spinner v-if="salvando" name="crescent" />
            <span v-else>Usar este local</span>
          </ion-button>
        </div>
      </ion-content>
    </ion-modal>
  </div>
</template>

<script setup>
// Campo "Local" do cadastro de evento: digitar e escolher.
// Mostra primeiro os locais já cadastrados (sem gastar cota do Google), depois as sugestões
// do Google (ou do OpenStreetMap) e, por último, "Marcar no mapa" para qualquer outro ponto.
// Um lugar novo escolhido na lista vira um Local na API, com nome, endereço e coordenadas.
import { computed, nextTick, reactive, ref } from 'vue'
import {
  IonButton, IonButtons, IonContent, IonHeader, IonIcon, IonInput, IonModal, IonSearchbar, IonSpinner, IonTitle, IonToolbar,
} from '@ionic/vue'
import { bookmarkOutline, locateOutline, location, locationOutline, mapOutline } from 'ionicons/icons'
import { Geolocation } from '@capacitor/geolocation'
import MapaSeletor from '@/components/MapaSeletor.vue'
import { api } from '@/services/api'
import { avisar, avisarErro } from '@/services/avisos'
import { buscarLugares, detalharLugar, distanciaMetros, enderecoAutomatico, normalizar } from '@/services/lugares'

const props = defineProps({
  modelValue: { type: Number, default: null },
  locais: { type: Array, default: () => [] },
})
const emit = defineEmits(['update:modelValue', 'criado'])

const texto = ref('')
const buscando = ref(false)
const sugestoes = ref([])
const fonte = ref('google')
const carregando = ref(false)
const erroBusca = ref('')
const salvando = ref(false)
const mapaAberto = ref(false)
const localizando = ref(false)
const campo = ref(null)
const seletor = ref(null)
const novo = reactive({ nome: '', endereco: '', latitude: null, longitude: null })

const selecionado = computed(() => props.locais.find((l) => l.id === props.modelValue) ?? null)

// Locais já cadastrados que combinam com o texto (sem texto: os primeiros da lista).
const cadastrados = computed(() => {
  const t = normalizar(texto.value)
  const lista = t ? props.locais.filter((l) => normalizar(`${l.nome} ${l.endereco || ''}`).includes(t)) : props.locais
  return lista.slice(0, t ? 4 : 5)
})

async function abrirBusca() {
  buscando.value = true
  texto.value = ''
  sugestoes.value = []
  await nextTick()
  campo.value?.$el?.setFocus?.()
}

// Espera a pessoa parar de digitar antes de consultar o Google (economiza a cota diária).
let espera = null
let pedidoAtual = 0
function aoDigitar() {
  clearTimeout(espera)
  erroBusca.value = ''
  if (texto.value.trim().length < 3) {
    sugestoes.value = []
    carregando.value = false
    return
  }
  carregando.value = true
  espera = setTimeout(buscar, 450)
}

async function buscar() {
  const pedido = ++pedidoAtual
  try {
    const r = await buscarLugares(texto.value)
    if (pedido !== pedidoAtual) return
    fonte.value = r.fonte || fonte.value
    sugestoes.value = r.itens
  } catch (erro) {
    if (pedido !== pedidoAtual) return
    sugestoes.value = []
    erroBusca.value = erro.message || 'A busca de lugares não respondeu. Marque o local no mapa.'
  } finally {
    if (pedido === pedidoAtual) carregando.value = false
  }
}

function limpar() {
  clearTimeout(espera)
  texto.value = ''
  sugestoes.value = []
  carregando.value = false
}

function escolher(local) {
  emit('update:modelValue', local.id)
  buscando.value = false
  limpar()
}

function escolherCadastrado(local) {
  escolher(local)
}

/** Reaproveita um local já cadastrado no mesmo ponto (até 80 m) em vez de duplicar. */
function localParecido(dados) {
  return props.locais.find(
    (l) => distanciaMetros(l, dados) < 80 && (normalizar(l.nome) === normalizar(dados.nome) || distanciaMetros(l, dados) < 15),
  )
}

async function criarOuReaproveitar(dados) {
  const existente = localParecido(dados)
  if (existente) return existente
  const local = await api.criarLocal({
    nome: dados.nome.trim().slice(0, 120),
    latitude: Number(dados.latitude.toFixed(6)),
    longitude: Number(dados.longitude.toFixed(6)),
    endereco: dados.endereco ? dados.endereco.slice(0, 255) : null,
  })
  emit('criado', local)
  return local
}

async function escolherSugestao(s) {
  salvando.value = true
  try {
    const dados = await detalharLugar(s)
    escolher(await criarOuReaproveitar(dados))
  } catch (erro) {
    avisarErro(erro)
  } finally {
    salvando.value = false
  }
}

function abrirMapa() {
  Object.assign(novo, { nome: texto.value.trim(), endereco: '', latitude: null, longitude: null })
  mapaAberto.value = true
}

// Ao marcar o ponto, o endereço (rua, número, bairro) é buscado sozinho.
const buscaEndereco = enderecoAutomatico(novo)

function marcarPonto(lat, lng) {
  novo.latitude = lat
  novo.longitude = lng
  buscaEndereco.atualizar(lat, lng)
}

async function minhaLocalizacao() {
  localizando.value = true
  try {
    const pos = await Geolocation.getCurrentPosition({ enableHighAccuracy: true, timeout: 15000 })
    marcarPonto(pos.coords.latitude, pos.coords.longitude)
    seletor.value?.irPara(pos.coords.latitude, pos.coords.longitude)
  } catch {
    avisar('Não foi possível obter sua localização. Verifique se o GPS e a permissão estão ativos.')
  } finally {
    localizando.value = false
  }
}

async function salvarDoMapa() {
  if (novo.nome.trim().length < 2) return avisar('Informe o nome do local.')
  if (novo.latitude === null) return avisar('Toque no mapa para marcar onde fica o local.')
  salvando.value = true
  try {
    const local = await criarOuReaproveitar({ ...novo, endereco: novo.endereco.trim() || null })
    mapaAberto.value = false
    escolher(local)
  } catch (erro) {
    avisarErro(erro)
  } finally {
    salvando.value = false
  }
}
</script>

<style scoped>
.escolhido {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 12px 6px 12px 12px;
}
.escolhido-icone {
  width: 40px;
  height: 40px;
  flex-shrink: 0;
  border-radius: 12px;
  display: grid;
  place-items: center;
  background: var(--cat-suave, #fde7ef);
  color: var(--cat, var(--ef-pitaya));
  font-size: 20px;
}
.escolhido-texto {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
}
.escolhido-texto strong {
  font-size: 15px;
}
.escolhido-texto span {
  font-size: 12px;
  color: var(--ion-color-medium);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.trocar {
  margin: 0;
  font-weight: 700;
}
.campo-busca {
  padding: 0;
  --border-radius: 14px;
  --box-shadow: none;
  --background: #fff;
}
.resultados {
  margin-top: 6px;
  padding: 4px 0;
  overflow: hidden;
}
.grupo {
  display: flex;
  align-items: center;
  gap: 6px;
  margin: 10px 14px 2px;
  font-size: 11px;
  font-weight: 800;
  letter-spacing: 0.05em;
  text-transform: uppercase;
  color: var(--ion-color-medium);
}
.grupo ion-spinner {
  width: 18px;
  height: 14px;
}
.opcao {
  width: 100%;
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 10px 14px;
  border: 0;
  background: none;
  font: inherit;
  color: inherit;
  text-align: left;
  cursor: pointer;
}
.opcao:disabled {
  opacity: 0.5;
}
.opcao ion-icon {
  flex-shrink: 0;
  font-size: 20px;
  color: var(--cat, var(--ef-pitaya));
}
.opcao-texto {
  min-width: 0;
  display: flex;
  flex-direction: column;
}
.opcao-texto strong {
  font-size: 15px;
  font-weight: 600;
}
.opcao-texto small {
  font-size: 12px;
  color: var(--ion-color-medium);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.opcao-mapa {
  border-top: 1px solid #f0ebf7;
  margin-top: 4px;
}
.opcao-mapa strong {
  color: var(--cat, var(--ef-pitaya));
  font-weight: 700;
}
.vazio {
  margin: 4px 14px 8px;
  font-size: 13px;
  color: var(--ion-color-medium);
}
.leve {
  font-weight: 500;
  color: var(--ion-color-medium);
}
.ajuda {
  margin: 6px 2px 0;
  font-size: 12px;
  color: var(--ion-color-medium);
}
.formulario-mapa {
  display: flex;
  flex-direction: column;
  gap: 16px;
}
.rotulo-linha {
  display: flex;
  justify-content: space-between;
  align-items: center;
}
.rotulo-linha ion-button {
  margin: 0;
  --padding-end: 0;
  height: 28px;
  font-size: 13px;
}
</style>
