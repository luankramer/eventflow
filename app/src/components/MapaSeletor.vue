<template>
  <div>
    <!-- altura no próprio elemento: o mapa lê o tamanho antes do CSS da tela carregar -->
    <div ref="elementoMapa" class="mapa-seletor cartao" :style="{ height: `${altura}px` }" />
    <p class="dica">Toque no mapa ou arraste o marcador para ajustar.</p>
  </div>
</template>

<script setup>
// Mapa para escolher um ponto: toque no mapa ou arraste o pino.
// Usado no cadastro de local e no "Marcar no mapa" do cadastro de evento.
import { onBeforeUnmount, ref, watch } from 'vue'
import { CENTRO_PADRAO, aoFalharGoogle, criarMapa } from '@/services/mapa'

const props = defineProps({
  latitude: { type: Number, default: null },
  longitude: { type: Number, default: null },
  altura: { type: Number, default: 220 },
})
const emit = defineEmits(['mudar'])

const elementoMapa = ref(null)
let mapa = null
let marcador = null
let montando = false

const temPonto = () => props.latitude !== null && props.longitude !== null

function colocarPino(lat, lng) {
  if (!mapa) return
  if (!marcador) {
    marcador = mapa.marcador({
      lat,
      lng,
      arrastavel: true,
      aoArrastar: (la, ln) => emit('mudar', la, ln),
    })
  } else {
    marcador.mover(lat, lng)
  }
}

/** Cria o mapa. Chame quando o elemento já estiver visível (tela ou janela aberta). */
async function iniciar() {
  if (montando || !elementoMapa.value) return
  if (mapa) {
    mapa.atualizarTamanho()
    return
  }
  montando = true
  try {
    mapa = await criarMapa(elementoMapa.value, { zoom: 13 })
    mapa.aoClicar((lat, lng) => emit('mudar', lat, lng))
    marcador = null
    if (temPonto()) {
      colocarPino(props.latitude, props.longitude)
      mapa.centralizar(props.latitude, props.longitude, 16)
    } else {
      mapa.centralizar(CENTRO_PADRAO[0], CENTRO_PADRAO[1], 13)
    }
    setTimeout(() => mapa?.atualizarTamanho(), 300)
  } finally {
    montando = false
  }
}

/** Leva o mapa até um ponto (ex.: "Minha localização"). */
function irPara(lat, lng) {
  if (!mapa) return
  colocarPino(lat, lng)
  mapa.centralizar(lat, lng, Math.max(mapa.zoom(), 16))
}

// Coordenadas mudaram fora do mapa (digitadas ou carregadas): o pino acompanha.
watch(
  () => [props.latitude, props.longitude],
  () => {
    if (temPonto()) colocarPino(props.latitude, props.longitude)
  },
)

// Se a chave do Google for recusada, refaz o mapa com OpenStreetMap.
const pararDeOuvir = aoFalharGoogle(() => {
  mapa?.destruir()
  mapa = null
  iniciar()
})

onBeforeUnmount(() => {
  pararDeOuvir()
  mapa?.destruir()
  mapa = null
})

defineExpose({ iniciar, irPara })
</script>

<style scoped>
.dica {
  font-size: 12px;
  color: var(--ion-color-medium);
  margin: 6px 2px 0;
}
</style>
