export type ActionGuard = {
  begin: (key: string) => boolean
  release: (key: string) => void
  clear: () => void
}

export function createActionGuard(): ActionGuard {
  const activeKeys = new Set<string>()

  return {
    begin(key) {
      if (activeKeys.has(key)) return false
      activeKeys.add(key)
      return true
    },
    release(key) {
      activeKeys.delete(key)
    },
    clear() {
      activeKeys.clear()
    },
  }
}
