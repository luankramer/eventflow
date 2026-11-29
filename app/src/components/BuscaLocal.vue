<template>
  <div class="busca-local">
    <!-- 1. Local já escolhido para o evento -->
    <div v-if="selecionado && !buscando && !revisao" class="escolhido cartao">
      <div class="escolhido-icone"><ion-icon :icon="location" /></div>
      <div class="escolhido-texto">
        <strong>{{ selecionado.nome }}</strong>
        <span v-if="selecionado.endereco">{{ selecionado.endereco }}</span>
      </div>
      <ion-button fill="clear" size="small" class="trocar" @click="abrirBusca">Trocar</ion-button>
    </div>

    <!-- 2. Conferência: o lugar encontrado já está salvo no EventFlow? -->
    <div v-else-if="revisao" class="revisao cartao" :class="revisao.existente ? 'ja-salvo' : 'novo-local'">
      <p class="selo-revisao">
        <ion-icon :icon="revisao.existente ? checkmarkCircle : alertCircle" />
        {{ revisao.existente ? 'Já cadastrado no EventFlow' : 'Local ainda não cadastrado' }}
      </p>

      <template v-if="revisao.existente">
        <strong class="revisao-nome">{{ revisao.existente.nome }}</strong>
        <span v-if="revisao.existente.endereco" class="revisao-endereco">{{ revisao.existente.endereco }}</span>
        <ion-button expand="block" class="botao-grande usar-existente" @click="escolher(revisao.existente)">Usar este local</ion-button>
      </template>

      <template v-else>
        <label class="rotulo" for="revisao-nome">Nome do local</label>
        <ion-input id="revisao-nome" v-model="revisao.dados.nome" fill="outline" :maxlength="120" />
        <label class="rotulo" for="revisao-endereco">Endereço</label>
        <ion-input id="revisao-endereco" v-model="revisao.dados.endereco" fill="outline" :maxlength="255" placeholder="Rua, número, bairro" />
        <p class="coordenadas">{{ revisao.dados.latitude.toFixed(5) }}, {{ revisao.dados.longitude.toFixed(5) }}</p>
        <ion-button expand="block" class="botao-grande cadastrar-local" :disabled="salvando" @click="cadastrar(revisao.dados)">
          <ion-spinner v-if="salvando" name="crescent" />
          <span v-else>Cadastrar local</span>
        </ion-button>
        <ion-button expand="block" fill="clear" size="small" @click="abrirMapa(revisao.dados)">
          <ion-icon slot="start" :icon="mapOutline" /> Ajustar no mapa
        </ion-button>
      </template>
      <ion-button expand="block" fill="clear" size="small" color="medium" class="voltar-busca" @click="revisao = null">Voltar à busca</ion-button>
    </div>

    <!-- 3. Busca -->
    <template v-else>
      <ion-searchbar
        ref="campo"
        v-model="texto"
        class="campo-busca"
        placeholder="Nome ou endereço (ex.: UniNorte)"
        :debounce="0"
        show-cancel-button="never"
        @ionInput="aoDigitar"
        @ionClear="limpar"
      />

      <div class="resultados cartao">
        <template v-if="texto.trim().length >= 3">
          <p class="grupo">
            {{ fonte === 'osm' ? 'Sugestões do OpenStreetMap' : 'Sugestões do Google Maps' }}
            <ion-spinner v-if="carregando" name="dots" />
          </p>
          <button
            v-for="s in sugestoes"
            :key="s.id"
            type="button"
            class="opcao opcao-sugestao"
            :disabled="conferindo"
            @click="conferirSugestao(s)"
          >
            <ion-icon :icon="locationOutline" />
            <span class="opcao-texto"><strong>{{ s.nome }}</strong><small v-if="s.endereco">{{ s.endereco }}</small></span>
            <span v-if="jaSalvoPeloNome(s)" class="marca-salvo">Já salvo</span>
          </button>
          <p v-if="!carregando && !sugestoes.length" class="vazio">{{ erroBusca || 'Nenhum lugar encontrado com esse nome.' }}</p>
        </template>

        <template v-if="cadastrados.length">
          <p class="grupo">Já cadastrados no EventFlow</p>
          <button v-for="l in cadastrados" :key="`c-${l.id}`" type="button" class="opcao opcao-cadastrado" @click="escolher(l)">
            <ion-icon :icon="bookmarkOutline" />
            <span class="opcao-texto"><strong>{{ l.nome }}</strong><small v-if="l.endereco">{{ l.endereco }}</small></span>
          </button>
        </template>

        <p v-if="!texto.trim()" class="vazio">Digite o nome ou o endereço do local para buscar no Google Maps.</p>
        <p v-else-if="texto.trim().length < 3 && !cadastrados.length" class="vazio">Digite pelo menos 3 letras.</p>

        <button type="button" class="opcao opcao-mapa" @click="abrirMapa()">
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

          <!-- conferência: já existe um local salvo neste ponto? -->
          <div v-if="existenteNoPonto" class="aviso-existente">
            <ion-icon :icon="checkmarkCircle" />
            <span>Já existe um local cadastrado aqui: <b>{{ existenteNoPonto.nome }}</b></span>
          </div>
          <ion-button v-if="existenteNoPonto" expand="block" class="botao-grande usar-local" @click="escolherDoMapa(existenteNoPonto)">
            Usar “{{ existenteNoPonto.nome }}”
          </ion-button>
          <ion-button
            expand="block"
            class="botao-grande cadastrar-do-mapa"
            :fill="existenteNoPonto ? 'outline' : 'solid'"
            :disabled="salvando"
            @click="salvarDoMapa"
          >
            <ion-spinner v-if="salvando" name="crescent" />
            <span v-else>{{ existenteNoPonto ? 'Cadastrar como novo local' : 'Cadastrar local' }}</span>
          </ion-button>
        </div>
      </ion-content>
    </ion-modal>
  </div>
</template>

<script setup>
// Campo "Onde" do cadastro de evento.
// 1. A pessoa digita o nome ou o endereço e escolhe na lista do Google Maps (ou do
//    OpenStreetMap, se o Google não responder), ou marca o ponto no mapa.
// 2. O app confere se aquele lugar já está salvo no EventFlow (mesmo ponto, ou mesmo nome
//    bem perto). Se já está, oferece "Usar este local"; se não está, mostra os dados e só
//    salva quando a pessoa toca em "Cadastrar local".
// Os locais cadastrados são os da API: é a eles que o evento fica ligado e aparece no mapa.
import { computed, nextTick, reactive, ref } from 'vue'
import {
  IonButton, IonButtons, IonContent, IonHeader, IonIcon, IonInput, IonModal, IonSearchbar, IonSpinner, IonTitle, IonToolbar,
} from '@ionic/vue'
import {
  alertCircle, bookmarkOutline, checkmarkCircle, locateOutline, location, locationOutline, mapOutline,
} from 'ionicons/icons'
import { Geolocation } from '@capacitor/geolocation'
import MapaSeletor from '@/components/MapaSeletor.vue'
import { api } from '@/services/api'
import { avisar, avisarErro, avisarSucesso } from '@/services/avisos'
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
const conferindo = ref(false)
const salvando = ref(false)
const revisao = ref(null) // { existente: local | null, dados: { nome, endereco, latitude, longitude } }
const mapaAberto = ref(false)
const localizando = ref(false)
const campo = ref(null)
const seletor = ref(null)
const novo = reactive({ nome: '', endereco: '', latitude: null, longitude: null })

const selecionado = computed(() => props.locais.find((l) => l.id === props.modelValue) ?? null)

// Locais já salvos que combinam com o texto digitado (nome ou endereço).
const cadastrados = computed(() => {
  const t = normalizar(texto.value)
  if (t.length < 2) return []
  return props.locais.filter((l) => normalizar(`${l.nome} ${l.endereco || ''}`).includes(t)).slice(0, 4)
})

/** Mesmo lugar já salvo: até 25 m, ou até 150 m com o mesmo nome. */
function localSalvo(dados) {
  if (dados?.latitude == null) return null
  let melhor = null
  for (const l of props.locais) {
    const d = distanciaMetros(l, dados)
    const mesmoNome = normalizar(l.nome) === normalizar(dados.nome)
    if ((d < 25 || (mesmoNome && d < 150)) && (!melhor || d < melhor.d)) melhor = { l, d }
  }
  return melhor?.l ?? null
}

// Só pelo nome, para marcar na lista do Google o que provavelmente já está salvo.
const jaSalvoPeloNome = (s) => props.locais.some((l) => normalizar(l.nome) === normalizar(s.nome))

async function abrirBusca() {
  buscando.value = true
  revisao.value = null
  limpar()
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
  revisao.value = null
  limpar()
}

/** Escolheu um lugar do Google: confere se já está salvo antes de qualquer cadastro. */
async function conferirSugestao(s) {
  conferindo.value = true
  try {
    const dados = await detalharLugar(s)
    revisao.value = { existente: localSalvo(dados), dados: { ...dados, endereco: dados.endereco || '' } }
  } catch (erro) {
    avisarErro(erro)
  } finally {
    conferindo.value = false
  }
}

async function cadastrar(dados) {
  if ((dados.nome || '').trim().length < 2) return avisar('Informe o nome do local.')
  salvando.value = true
  try {
    const local = await api.criarLocal({
      nome: dados.nome.trim().slice(0, 120),
      latitude: Number(dados.latitude.toFixed(6)),
      longitude: Number(dados.longitude.toFixed(6)),
      endereco: (dados.endereco || '').trim().slice(0, 255) || null,
    })
    emit('criado', local)
    avisarSucesso(`Local “${local.nome}” cadastrado.`)
    mapaAberto.value = false
    escolher(local)
  } catch (erro) {
    avisarErro(erro)
  } finally {
    salvando.value = false
  }
}

// ---------- Marcar no mapa ----------
const buscaEndereco = enderecoAutomatico(novo)
const existenteNoPonto = computed(() => localSalvo(novo))

function abrirMapa(dados = null) {
  Object.assign(novo, dados
    ? { nome: dados.nome, endereco: dados.endereco || '', latitude: dados.latitude, longitude: dados.longitude }
    : { nome: texto.value.trim(), endereco: '', latitude: null, longitude: null })
  mapaAberto.value = true
}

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

function escolherDoMapa(local) {
  mapaAberto.value = false
  escolher(local)
}

function salvarDoMapa() {
  if (novo.nome.trim().length < 2) return avisar('Informe o nome do local.')
  if (novo.latitude === null) return avisar('Toque no mapa para marcar onde fica o local.')
  return cadastrar({ ...novo })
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

.revisao {
  padding: 14px;
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.selo-revisao {
  align-self: flex-start;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  margin: 0 0 4px;
  padding: 5px 10px;
  border-radius: 999px;
  font-size: 13px;
  font-weight: 700;
}
.ja-salvo .selo-revisao {
  background: #ddf6f2;
  color: #0b6e64;
}
.novo-local .selo-revisao {
  background: #fff3d1;
  color: #7a5200;
}
.revisao-nome {
  font-size: 17px;
}
.revisao-endereco {
  font-size: 13px;
  color: var(--ion-color-medium);
}
.revisao .rotulo {
  margin-top: 4px;
  font-size: 13px;
  font-weight: 700;
  color: var(--ef-tinta-2, #554c6b);
}
.coordenadas {
  margin: 0;
  font-size: 12px;
  color: var(--ion-color-medium);
  font-variant-numeric: tabular-nums;
}
.revisao .botao-grande {
  margin-top: 6px;
}
.marca-salvo {
  flex-shrink: 0;
  margin-left: auto;
  padding: 3px 8px;
  border-radius: 999px;
  background: #ddf6f2;
  color: #0b6e64;
  font-size: 11px;
  font-weight: 800;
}
.aviso-existente {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 10px 12px;
  border-radius: 12px;
  background: #ddf6f2;
  color: #0b6e64;
  font-size: 14px;
}
.aviso-existente ion-icon {
  font-size: 20px;
  flex-shrink: 0;
}
</style>
