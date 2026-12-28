import { ref } from 'vue';
import { defineStore } from 'pinia';
import { getSupabase } from '../lib/supabase';
import type { AppSettingsRow } from '../types/db';
import { isLocalMode } from '../lib/runtime';
import { readLocalDatabase, writeLocalDatabase } from '../lib/localDatabase';

/**
 * Configurações globais do app (hoje só uma: permitir criação de conta).
 * A linha é lida SEM precisar estar logado — a tela de Login usa isso pra
 * decidir se mostra "Criar conta" — e só pode ser alterada por quem já
 * está autenticado (ver policies em supabase/schema.sql).
 */
export const useSettingsStore = defineStore('settings', () => {
  const permitirCadastro = ref(true);
  const cacheTtlMinutos = ref(30);
  const chavePix = ref('');
  const nomeRecebedor = ref('');
  const loaded = ref(false);
  const saving = ref(false);

  async function fetch(): Promise<void> {
    if (isLocalMode) {
      const config = readLocalDatabase().config;
      chavePix.value = config.chavePix;
      nomeRecebedor.value = config.nomeRecebedor;
      loaded.value = true;
      return;
    }
    const { data, error } = await getSupabase().from('app_settings').select('*').eq('id', true).maybeSingle();
    if (!error && data) {
      const row = data as AppSettingsRow;
      permitirCadastro.value = row.permitir_cadastro;
      cacheTtlMinutos.value = row.cache_ttl_minutos;
      chavePix.value = row.chave_pix ?? '';
      nomeRecebedor.value = row.nome_recebedor ?? '';
    }
    loaded.value = true;
  }

  async function setPermitirCadastro(valor: boolean): Promise<boolean> {
    const anterior = permitirCadastro.value;
    permitirCadastro.value = valor; // otimista
    if (isLocalMode) return true;
    saving.value = true;
    const { error } = await getSupabase().from('app_settings').update({ permitir_cadastro: valor }).eq('id', true);
    saving.value = false;
    if (error) { permitirCadastro.value = anterior; return false; }
    return true;
  }

  async function setCacheTtlMinutos(valor: number): Promise<boolean> {
    const anterior = cacheTtlMinutos.value;
    cacheTtlMinutos.value = valor; // otimista
    if (isLocalMode) return true;
    saving.value = true;
    const { error } = await getSupabase().from('app_settings').update({ cache_ttl_minutos: valor }).eq('id', true);
    saving.value = false;
    if (error) { cacheTtlMinutos.value = anterior; return false; }
    return true;
  }

  async function setConfig(chave: string, nome: string): Promise<boolean> {
    const chaveAnterior = chavePix.value;
    const nomeAnterior = nomeRecebedor.value;
    chavePix.value = chave;
    nomeRecebedor.value = nome;
    if (isLocalMode) {
      const database = readLocalDatabase();
      database.config = { chavePix: chave, nomeRecebedor: nome };
      writeLocalDatabase(database);
      return true;
    }
    saving.value = true;
    const { error } = await getSupabase().from('app_settings').update({ chave_pix: chave, nome_recebedor: nome }).eq('id', true);
    saving.value = false;
    if (error) {
      chavePix.value = chaveAnterior;
      nomeRecebedor.value = nomeAnterior;
      return false;
    }
    return true;
  }

  return {
    permitirCadastro, cacheTtlMinutos, chavePix, nomeRecebedor, loaded, saving,
    fetch, setPermitirCadastro, setCacheTtlMinutos, setConfig,
  };
});
