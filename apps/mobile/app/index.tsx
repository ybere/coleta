import { useQuery } from '@tanstack/react-query'
import { ActivityIndicator, FlatList, Text, View } from 'react-native'
import { useSdk } from '../providers/app'

// Online localities list — the minimal end-to-end thread: TanStack Query drives a
// single SDK call and renders the result. No offline cache, no coordinates.
export default function LocalitiesScreen() {
  const sdk = useSdk()
  const { data, isPending } = useQuery({
    queryKey: ['localities', { include_count: true }],
    queryFn: () => sdk.catalog.localities({ include_count: true }),
  })

  if (isPending) {
    return (
      <View className="flex-1 items-center justify-center bg-background">
        <ActivityIndicator color="#0d6f45" />
        <Text className="mt-2 text-md text-muted-foreground">Carregando localidades...</Text>
      </View>
    )
  }

  const items = data?.items ?? []

  if (items.length === 0) {
    return (
      <View className="flex-1 items-center justify-center bg-background p-4">
        <Text className="text-md text-muted-foreground">Nenhuma localidade encontrada.</Text>
      </View>
    )
  }

  return (
    <FlatList
      className="flex-1 bg-background"
      data={items}
      keyExtractor={(item) => item.locality_id}
      renderItem={({ item }) => (
        <View className="border-border border-b p-4">
          <Text className="text-base text-foreground">{item.name}</Text>
          {item.producers_count !== undefined ? (
            <Text className="text-sm text-muted-foreground">{item.producers_count} produtores</Text>
          ) : null}
        </View>
      )}
    />
  )
}
