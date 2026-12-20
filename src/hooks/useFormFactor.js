import { useEffect, useState } from 'react'
import { readFormFactor, TABLET_QUERY, WIDE_QUERY } from '../lib/formFactor.js'

export function useFormFactor() {
  const [factor, setFactor] = useState(() => readFormFactor())

  useEffect(() => {
    const update = () => setFactor(readFormFactor(window))
    const queries = [TABLET_QUERY, WIDE_QUERY]
      .map((query) => window.matchMedia?.(query))
      .filter(Boolean)

    queries.forEach((query) => query.addEventListener('change', update))
    window.addEventListener('resize', update)
    update()
    return () => {
      queries.forEach((query) => query.removeEventListener('change', update))
      window.removeEventListener('resize', update)
    }
  }, [])

  return factor
}
