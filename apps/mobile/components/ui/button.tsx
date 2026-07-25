import { cva, type VariantProps } from 'class-variance-authority'
import type { ComponentProps } from 'react'
import { Pressable } from 'react-native'
import { TextClassContext } from '@/components/ui/text'
import { cn } from '@/lib/utils'

// Variants mirror the web shadcn Button (same names) so the two platforms share one vocabulary.
// Colors resolve through the CSS variables in global.css via the @coleta/tokens preset.
const buttonVariants = cva(
  'flex flex-row items-center justify-center gap-2 rounded-md active:opacity-90 disabled:opacity-50',
  {
    variants: {
      variant: {
        default: 'bg-primary',
        destructive: 'bg-destructive',
        outline: 'border border-input bg-background active:bg-accent',
        secondary: 'bg-secondary',
        ghost: 'active:bg-accent',
        link: '',
      },
      size: {
        default: 'h-tap px-4',
        sm: 'h-10 px-3',
        lg: 'h-tap px-8',
        icon: 'h-tap w-tap',
      },
    },
    defaultVariants: { variant: 'default', size: 'default' },
  },
)

const buttonTextVariants = cva('text-lg font-medium', {
  variants: {
    variant: {
      default: 'text-primary-foreground',
      destructive: 'text-destructive-foreground',
      outline: 'text-foreground group-active:text-accent-foreground',
      secondary: 'text-secondary-foreground',
      ghost: 'text-foreground group-active:text-accent-foreground',
      link: 'text-primary underline',
    },
    size: { default: '', sm: 'text-md', lg: '', icon: '' },
  },
  defaultVariants: { variant: 'default', size: 'default' },
})

type ButtonProps = ComponentProps<typeof Pressable> & VariantProps<typeof buttonVariants>

function Button({ className, variant, size, ...props }: ButtonProps) {
  return (
    <TextClassContext.Provider value={buttonTextVariants({ variant, size })}>
      <Pressable
        className={cn(buttonVariants({ variant, size }), className)}
        role="button"
        {...props}
      />
    </TextClassContext.Provider>
  )
}

export { Button, buttonTextVariants, buttonVariants }
