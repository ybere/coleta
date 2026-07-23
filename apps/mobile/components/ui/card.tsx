import type { ComponentProps } from 'react'
import { View } from 'react-native'
import { Text, TextClassContext } from '@/components/ui/text'
import { cn } from '@/lib/utils'

// Mirrors the web shadcn Card family (same parts) for cross-platform parity. Native has no <div>, so
// each part is a View; Title/Description are Text so the color/size come from the vendored variants.
function Card({ className, ...props }: ComponentProps<typeof View>) {
  return <View className={cn('rounded-lg border border-border bg-card', className)} {...props} />
}

function CardHeader({ className, ...props }: ComponentProps<typeof View>) {
  return <View className={cn('flex flex-col gap-1 p-6', className)} {...props} />
}

function CardTitle({ className, ...props }: ComponentProps<typeof Text>) {
  return (
    <TextClassContext.Provider value="text-2xl font-semibold text-card-foreground">
      <Text className={className} {...props} />
    </TextClassContext.Provider>
  )
}

function CardDescription({ className, ...props }: ComponentProps<typeof Text>) {
  return (
    <TextClassContext.Provider value="text-md text-muted-foreground">
      <Text className={className} {...props} />
    </TextClassContext.Provider>
  )
}

function CardContent({ className, ...props }: ComponentProps<typeof View>) {
  return <View className={cn('p-6 pt-0', className)} {...props} />
}

function CardFooter({ className, ...props }: ComponentProps<typeof View>) {
  return <View className={cn('flex flex-row items-center p-6 pt-0', className)} {...props} />
}

export { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle }
