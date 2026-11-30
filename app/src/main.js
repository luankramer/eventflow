import { createApp } from 'vue'
import { IonicVue } from '@ionic/vue'

import App from './App.vue'
import router from './router'
import { api, definirAoPerderSessao } from './services/api'
import { atualizarUsuario, carregarSessao, limparSessao, sessao } from './services/sessao'
import { avisar } from './services/avisos'

/* CSS base do Ionic */
import '@ionic/vue/css/core.css'
import '@ionic/vue/css/normalize.css'
import '@ionic/vue/css/structure.css'
import '@ionic/vue/css/typography.css'
import '@ionic/vue/css/padding.css'
import '@ionic/vue/css/flex-utils.css'
import '@ionic/vue/css/display.css'
import '@ionic/vue/css/text-alignment.css'

/* Tema do EventFlow */
import '@fontsource-variable/bricolage-grotesque'
import '@fontsource-variable/figtree'
import './theme.css'

// Token vencido ou inválido (401) ou conta bloqueada pelo ADM: limpa a sessão e volta ao login.
let saindo = false
definirAoPerderSessao(async (motivo) => {
  if (saindo) return // vários pedidos podem falhar juntos: avisa uma vez só
  saindo = true
  try {
    await limparSessao()
    await router.replace('/login')
    avisar(motivo === 'bloqueada' ? 'Sua conta foi bloqueada pelo administrador.' : 'Sua sessão expirou. Entre novamente.')
  } finally {
    setTimeout(() => (saindo = false), 1500)
  }
})

const app = createApp(App)
  .use(IonicVue, { mode: 'md' })
  .use(router)

async function iniciar() {
  await carregarSessao()
  // Valida a sessão salva em segundo plano e atualiza os dados do usuário.
  if (sessao.token) {
    api.eu().then(atualizarUsuario).catch(() => {})
  }
  await router.isReady()
  app.mount('#app')
}

iniciar()
