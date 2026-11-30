import { AuthGate, AuthProvider } from "@/components/auth"
import { EstimateWorkspace } from "@/components/estimate-workspace"

export default function Home() {
  return (
    <AuthProvider>
      <AuthGate>
        <EstimateWorkspace />
      </AuthGate>
    </AuthProvider>
  )
}
