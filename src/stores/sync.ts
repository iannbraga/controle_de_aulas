import { ref } from 'vue';
import { defineStore } from 'pinia';
import { getSupabase } from '../lib/supabase';
import { loadData } from '../lib/persistence';
import { importBackupToSupabase, migrateLegacyPaymentsToSupabase } from '../lib/migration';
import { isLocalMode } from '../lib/runtime';
import { useCatalogStore } from './catalog';
import { useAulasStore } from './aulas';
import { useFinanceStore } from './finance';
import { useSettingsStore } from './settings';
import { useAuthStore } from './auth';

const LOCAL_MIGRATION_FLAG = 'xadrez-migrado-supabase';

/**
 * Carrega os dados locais no modo dev ou, no modo Supabase, verifica se o
 * usuário já tem dados remotos e migra dados antigos deste navegador quando necessário.
 */
export const useSyncStore = defineStore('sync', () => {
  const status = ref<'idle' | 'checking' | 'migrating' | 'loading' | 'ready' | 'error'>('idle');
  const errorMsg = ref<string | null>(null);
  const migrationSummary = ref<string | null>(null);

  async function usuarioTemDadosNoSupabase(): Promise<boolean> {
    const { count, error } = await getSupabase().from('nucleos').select('id', { count: 'exact', head: true });
    if (error) return false;
    if ((count ?? 0) > 0) return true;
    const checks = await Promise.all([
      getSupabase().from('professores').select('id', { count: 'exact', head: true }),
      getSupabase().from('alunos').select('id', { count: 'exact', head: true }),
      getSupabase().from('aulas').select('id', { count: 'exact', head: true }),
    ]);
    return checks.some(r => (r.count ?? 0) > 0);
  }

  async function bootstrap(): Promise<void> {
    status.value = 'checking';
    errorMsg.value = null;
    try {
      const catalog = useCatalogStore();
      const aulasStore = useAulasStore();
      const financeStore = useFinanceStore();

      if (isLocalMode) {
        status.value = 'loading';
        await Promise.all([catalog.fetchAll(), aulasStore.fetchAll(), financeStore.fetchAll()]);
        status.value = 'ready';
        return;
      }

      let acabouDeMigrar = false;

      const jaMigrado = localStorage.getItem(LOCAL_MIGRATION_FLAG) === '1';
      if (!jaMigrado && !(await usuarioTemDadosNoSupabase())) {
        const local = loadData();
        const temDadosLocais = !!(local.professores?.length || local.alunos?.length || local.nucleos?.length || local.aulas?.length);
        if (temDadosLocais) {
          status.value = 'migrating';
          const resumo = await importBackupToSupabase(local);
          migrationSummary.value = `Migrado: ${resumo.aulas} aulas, ${resumo.professores} professores, ${resumo.alunos} alunos, ${resumo.nucleos} núcleos, ${resumo.responsaveis} responsáveis.`;
          acabouDeMigrar = true;
          // Dados acabaram de ser escritos direto no Supabase — descarta
          // qualquer cache antigo (de antes da migração) pra não reaparecer.
          catalog.clearCatalogCache();
          aulasStore.clearAulasCache();
        }
        localStorage.setItem(LOCAL_MIGRATION_FLAG, '1');
      }

      status.value = 'loading';
      const settings = useSettingsStore();
      if (!settings.loaded) await settings.fetch();
      const auth = useAuthStore();
      const paymentsMigrationFlag = `xadrez-recebimentos-legado-${auth.user?.id ?? 'usuario'}`;
      if (localStorage.getItem(paymentsMigrationFlag) !== '1') {
        await migrateLegacyPaymentsToSupabase();
        localStorage.setItem(paymentsMigrationFlag, '1');
      }
      const cacheTtlMs = acabouDeMigrar ? 0 : settings.cacheTtlMinutos * 60_000;
      await Promise.all([
        catalog.fetchAll(cacheTtlMs),
        aulasStore.fetchAll(cacheTtlMs),
        financeStore.fetchAll(),
      ]);
      status.value = 'ready';
    } catch (e: any) {
      status.value = 'error';
      errorMsg.value = e?.message ?? 'Erro ao carregar dados do Supabase.';
    }
  }

  function reset(): void {
    status.value = 'idle';
    errorMsg.value = null;
    migrationSummary.value = null;
    const catalog = useCatalogStore();
    const aulasStore = useAulasStore();
    const financeStore = useFinanceStore();
    catalog.limparEstadoLocal();
    aulasStore.limparEstadoLocal();
    financeStore.limparEstadoLocal();
    catalog.clearCatalogCache();
    aulasStore.clearAulasCache();
  }

  return { status, errorMsg, migrationSummary, bootstrap, reset };
});
