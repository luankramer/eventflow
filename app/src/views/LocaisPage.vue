<template>
  <ion-page>
    <ion-header class="ion-no-border">
      <ion-toolbar>
        <ion-buttons slot="start">
          <ion-back-button default-href="/tabs/cadastros" text="" />
        </ion-buttons>
        <ion-title>Locais</ion-title>
      </ion-toolbar>
      <ion-toolbar v-if="locais.length" class="barra-filtro">
        <ion-searchbar v-model="filtro" class="filtro-locais" placeholder="Filtrar por nome ou endereço" :debounce="0" />
      </ion-toolbar>
    </ion-header>

    <ion-content class="ion-padding">
      <ion-refresher slot="fixed" @ionRefresh="atualizar">
        <ion-refresher-content />
      </ion-refresher>

      <div v-if="carregando && !locais.length" class="centro"><ion-spinner name="crescent" /></div>

      <p v-if="locais.length" class="contagem">
        {{ filtro.trim() ? `${filtrados.length} de ${locais.length} locais` : `${locais.length} locais cadastrados` }} · toque para editar
      </p>

      <ion-list v-if="filtrados.length" class="lista-cartao" lines="full">
        <ion-item v-for="l in filtrados" :key="l.id" class="item-local" button :detail="true" :router-link="`/locais/${l.id}/editar`">
          <div slot="start" class="bolinha"><ion-icon :icon="location" /></div>
          <ion-label>
            <h2>{{ l.nome }}</h2>
            <p v-if="l.endereco">{{ l.endereco }}</p>
            <p class="coord">{{ l.latitude.toFixed(5) }}, {{ l.longitude.toFixed(5) }}</p>
          </ion-label>
        </ion-item>
      </ion-list>

      <div v-if="locais.length && !filtrados.length" class="vazio">
        <h3>Nenhum local encontrado</h3>
        <p>Nenhum local com “{{ filtro.trim() }}” no nome ou no endereço.</p>
      </div>

      <div v-if="!carregando && !locais.length" class="vazio">
        <div class="vazio-icone"><ion-icon :icon="mapOutline" /></div>
        <h3>Nenhum local</h3>
        <p>Cadastre os locais com latitude e longitude para os eventos aparecerem no mapa.</p>
        <ion-button router-link="/locais/novo">Novo local</ion-button>
      </div>

      <ion-fab slot="fixed" vertical="bottom" horizontal="end">
        <ion-fab-button router-link="/locais/novo" aria-label="Novo local">
          <ion-icon :icon="add" />
        </ion-fab-button>
      </ion-fab>
    </ion-content>
  </ion-page>
</template>

<script setup>
import { computed, ref } from 'vue'
import {
  IonBackButton, IonButton, IonButtons, IonContent, IonFab, IonFabButton, IonHeader, IonIcon, IonItem, IonLabel,
  IonList, IonPage, IonRefresher, IonRefresherContent, IonSearchbar, IonSpinner, IonTitle, IonToolbar, onIonViewWillEnter,
} from '@ionic/vue'
import { add, location, mapOutline } from 'ionicons/icons'
import { api } from '@/services/api'
import { avisarErro } from '@/services/avisos'
import { normalizar } from '@/services/lugares'

const locais = ref([])
const carregando = ref(true)
const filtro = ref('')

// Filtro por nome ou endereço, sem diferenciar acentos e maiúsculas.
const filtrados = computed(() => {
  const t = normalizar(filtro.value)
  return t ? locais.value.filter((l) => normalizar(`${l.nome} ${l.endereco || ''}`).includes(t)) : locais.value
})

async function carregar() {
  carregando.value = true
  try {
    locais.value = await api.locais()
  } catch (erro) {
    avisarErro(erro)
  } finally {
    carregando.value = false
  }
}

async function atualizar(ev) {
  await carregar()
  ev.target.complete()
}

onIonViewWillEnter(carregar)
</script>

<style scoped>
.barra-filtro {
  --padding-start: 8px;
  --padding-end: 8px;
}
.contagem {
  margin: 0 4px 10px;
  font-size: 13px;
  color: var(--ion-color-medium);
}
.centro {
  display: grid;
  place-items: center;
  padding: 40px;
}
.bolinha {
  width: 40px;
  height: 40px;
  border-radius: 13px;
  background: var(--ef-rio);
  display: grid;
  place-items: center;
  margin-right: 4px;
}
.bolinha ion-icon {
  color: #fff;
  font-size: 19px;
}
ion-label h2 {
  font-weight: 600;
  font-size: 16px;
}
.coord {
  font-size: 12px !important;
  font-variant-numeric: tabular-nums;
}
</style>
