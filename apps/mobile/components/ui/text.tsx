import * as React from 'react'
import { Text as RNText } from 'react-native'
import { cn } from '@/lib/utils'

// react-native-reusables pattern: a shared text-class context lets a parent (Button, Card) push the
// right foreground color/size onto its Text children without threading props. Native has no CSS
// inheritance, so this context is how `text-primary-foreground` reaches the label inside a Button.
const TextClassContext = React.createContext<string | undefined>(undefined)

function Text({ className, ...props }: React.ComponentProps<typeof RNText>) {
  const textClass = React.useContext(TextClassContext)
  return <RNText className={cn('text-base text-foreground', textClass, className)} {...props} />
}

export { Text, TextClassContext }
