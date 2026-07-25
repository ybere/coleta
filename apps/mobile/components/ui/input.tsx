import type { ComponentProps } from 'react'
import { TextInput } from 'react-native'
import { cn } from '@/lib/utils'

// Mirrors the web shadcn Input. Uses the `tap` height token (56px) for a comfortable touch target —
// the whole reason that token exists. Colors resolve through the CSS variables in global.css.
function Input({ className, ...props }: ComponentProps<typeof TextInput>) {
  return (
    <TextInput
      className={cn(
        'h-tap rounded-md border border-input bg-background px-3 text-base text-foreground',
        'placeholder:text-muted-foreground',
        props.editable === false && 'opacity-50',
        className,
      )}
      {...props}
    />
  )
}

export { Input }
