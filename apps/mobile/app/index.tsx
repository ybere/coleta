import { useQuery } from '@tanstack/react-query'
import { Link } from 'expo-router'
import type { ReactNode } from 'react'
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

  const items = data?.items ?? []

  let body: ReactNode
  if (isPending) {
    body = (
      <View className="flex-1 items-center justify-center bg-background">
        <ActivityIndicator color="#0d6f45" />
        <Text className="mt-2 text-md text-muted-foreground">Carregando localidades...</Text>
      </View>
    )
  } else if (items.length === 0) {
    body = (
      <View className="flex-1 items-center justify-center bg-background p-4">
        <Text className="text-md text-muted-foreground">Nenhuma localidade encontrada.</Text>
      </View>
    )
  } else {
    body = (
      <FlatList
        className="flex-1 bg-background"
        data={items}
        keyExtractor={(item) => item.locality_id}
        renderItem={({ item }) => (
          <View className="border-border border-b p-4">
            <Text className="text-base text-foreground">{item.name}</Text>
            {item.producers_count !== undefined ? (
              <Text className="text-sm text-muted-foreground">
                {item.producers_count} produtores
              </Text>
            ) : null}
          </View>
        )}
      />
    )
  }

  return (
    <View className="flex-1 bg-background">
      {/* The only way to reach a second screen today — the profile/avatar lives behind this link. */}
      <View className="flex-row justify-end border-border border-b p-4">
        <Link href="/profile" className="font-medium text-primary">
          Perfil
        </Link>
      </View>
      {body}
    </View>
  )
}
