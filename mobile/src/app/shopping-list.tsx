import { useQueryClient } from '@tanstack/react-query';
import { Check, ShoppingBasket } from 'lucide-react-native';
import { useRef, useState } from 'react';
import { View } from 'react-native';

import { Panel } from '@/components/cinematic';
import { Group, GroupRow, SCREEN_COLUMN } from '@/components/grouped';
import { Button, Page, PageSkeleton, ProgressBar, QueryError, Row, Text, TopBar, LargeTitle } from '@/components/ui';
import { useColors } from '@/providers/theme';
import { useDietPlan } from '@/hooks/queries';
import { api } from '@/lib/api';
import type { DietPlan, ShoppingItem } from '@/types/api';

const brl = (value: number) => value.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

export default function ShoppingListScreen() {
  const query = useDietPlan();
  if (query.isLoading) return <PageSkeleton title="Lista de compras" back tab={false} />;
  if (query.error) return <QueryError title="Lista de compras" back error={query.error} onRetry={query.refetch} />;
  return <ShoppingList key={query.data?.id} items={query.data?.shopping_list ?? []} />;
}

function ShoppingList({ items }: { items: ShoppingItem[] }) {
  const Colors = useColors();
  const qc = useQueryClient();
  const [list, setList] = useState(items);
  const checked = list.filter((item) => item.checked).length;
  const total = list.reduce((sum, item) => sum + (Number(item.preco_aprox) || 0), 0);
  // Each mark saves itself, one request at a time and always with the latest list.
  const latest = useRef(list), saving = useRef(false);
  const [failed, setFailed] = useState(false);
  const save = async () => {
    if (saving.current) return;
    saving.current = true;
    let sent: ShoppingItem[] | undefined;
    try {
      while (sent !== latest.current) {
        sent = latest.current;
        await api('/diet/shopping-list', { method: 'PUT', body: { shopping_list: sent } });
      }
      setFailed(false);
      qc.setQueryData<DietPlan | null>(['diet-plan'], (plan) => plan ? { ...plan, shopping_list: sent } : plan);
    } catch { setFailed(true); }
    finally { saving.current = false; }
  };
  const toggle = (index: number) => {
    const next = list.map((x, i) => i === index ? { ...x, checked: !x.checked } : x);
    latest.current = next;
    setList(next);
    void save();
  };
  return (
    <Page topBar={<TopBar back />} contentStyle={SCREEN_COLUMN}
      footer={failed ? <Button size="lg" title="Salvar de novo" onPress={save} /> : undefined}>
      <LargeTitle title="Lista de compras" />
      {list.length ? <>
        <Panel>
          <Row style={{ alignItems: 'baseline', gap: 6 }}>
            <Text font="display" style={{ fontSize: 40, lineHeight: 48, fontWeight: '700', fontVariant: ['tabular-nums'] }}>{checked}</Text>
            <Text font="display" muted style={{ flex: 1, fontSize: 18, fontWeight: '500' }}>/ {list.length} itens</Text>
            {total > 0 && (
              <View style={{ alignItems: 'flex-end' }}>
                <Text font="display" color={Colors.volt} style={{ fontSize: 20, lineHeight: 25, fontWeight: '600' }}>≈ {brl(total)}</Text>
                <Text muted style={{ fontSize: 10 }}>total aproximado</Text>
              </View>
            )}
          </Row>
          <ProgressBar value={checked / list.length * 100} />
          <Text muted style={{ fontSize: 11 }}>{failed ? 'As últimas marcas ainda não foram salvas.' : 'Marque o que você já comprou. A lista se guarda sozinha.'}</Text>
        </Panel>
        <Group title="Itens">
          {list.map((item, index) => (
            <GroupRow key={index}
              leading={
                <View style={{ width: 24, height: 24, borderRadius: 7, borderWidth: 1.5, borderColor: item.checked ? Colors.volt : Colors.lineStrong, backgroundColor: item.checked ? Colors.volt : 'transparent', alignItems: 'center', justifyContent: 'center' }}>
                  {item.checked && <Check size={15} strokeWidth={3} color={Colors.onVolt} />}
                </View>
              }
              title={item.item} caption={item.quantidade}
              value={Number(item.preco_aprox) > 0 ? brl(Number(item.preco_aprox)) : null}
              chevron={false}
              accessibilityLabel={`${item.item}, ${item.quantidade}${item.checked ? ', comprado' : ''}`}
              onPress={() => toggle(index)} />
          ))}
        </Group>
      </> : (
        <Group>
          <GroupRow icon={ShoppingBasket} title="Seu plano ainda não tem uma lista de compras." />
        </Group>
      )}
    </Page>
  );
}
