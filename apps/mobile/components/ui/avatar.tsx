import type { ComponentProps } from 'react'
import { Image, View } from 'react-native'
import { Text } from '@/components/ui/text'
import { cn } from '@/lib/utils'

// The react-native-reusables counterpart of the web shadcn Avatar — same name and shape. Native has no
// Radix, so the caller renders EITHER <AvatarImage> (when there is a url) or <AvatarFallback> (initials);
// there is no image-load state machine to fall back through.
function Avatar({ className, ...props }: ComponentProps<typeof View>) {
  return (
    <View
      className={cn(
        'h-10 w-10 items-center justify-center overflow-hidden rounded-full bg-muted',
        className,
      )}
      {...props}
    />
  )
}

function AvatarImage({ className, ...props }: ComponentProps<typeof Image>) {
  return <Image className={cn('h-full w-full', className)} {...props} />
}

function AvatarFallback({ className, ...props }: ComponentProps<typeof Text>) {
  return <Text className={cn('font-medium text-muted-foreground', className)} {...props} />
}

export { Avatar, AvatarFallback, AvatarImage }
