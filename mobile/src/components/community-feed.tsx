import { memo } from 'react';
import { View } from 'react-native';
import { router } from 'expo-router';
import { ActivityCard } from '@/components/community';
import { PhotoAction, PhotoStory } from '@/components/editorial';
import { Button, Text } from '@/components/ui';
import { feedItems, useFeed, type FeedScope } from '@/hooks/community';
import { errorMessage } from '@/lib/api';

/** Posts already on screen stay as they are when more arrive or one of them changes. */
const Post = memo(ActivityCard);

export function CommunityFeed({ scope }: { scope: FeedScope }) {
  const query = useFeed(scope);
  const items = feedItems(query.data);
  return <View>
    {query.isLoading && <Text muted>Carregando publicações…</Text>}
    {query.error && <><Text>{errorMessage(query.error)}</Text><Button title="Tentar novamente" onPress={() => query.refetch()} /></>}
    {!query.isLoading && !query.error && !items.length && (scope.scope === 'user'
      ? <Text muted style={{ paddingVertical: 24 }}>Nenhuma publicação ainda.</Text>
      // An empty feed is an invitation, not a blank list.
      : <PhotoStory cover="juntos" titleSize={26} style={{ height: 340, marginTop: 8 }}
          over={scope.scope === 'group' ? 'Neste clube' : 'Por aqui'}
          title={scope.scope === 'group' ? 'O primeiro momento é seu' : scope.scope === 'home' ? 'Siga quem te inspira' : 'Ainda está calmo por aqui'}
          meta={scope.scope === 'home' ? 'As publicações de quem você segue aparecem aqui.' : 'Uma foto, um treino, uma pausa: compartilhe como foi o seu dia.'}>
          {scope.scope === 'home'
            ? <PhotoAction title="Buscar pessoas" onPress={() => router.push('/community/people')} />
            : <PhotoAction title="Nova publicação" onPress={() => router.push(scope.scope === 'group' ? { pathname: '/community/post', params: { groupId: scope.groupId } } : '/community/post')} />}
        </PhotoStory>)}
    {items.map(a => <Post key={a.id} activity={a} />)}
    {query.hasNextPage && <Button title="Ver mais" variant="outline" loading={query.isFetchingNextPage} onPress={() => query.fetchNextPage()} />}
  </View>;
}
