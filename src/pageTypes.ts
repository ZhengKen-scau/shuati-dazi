import type { CloudSession } from '@tencent-ai/workbuddy-cloud-sdk'

export interface PageProps {
  session: CloudSession
  navigate: (path: string) => void
  toast: (text: string, kind?: 'info' | 'success' | 'error') => void
}
