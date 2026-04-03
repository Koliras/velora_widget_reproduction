export const env = {
  PRIVATE_KEY: import.meta.env.VITE_PRIVATE_KEY || '',
  NODE_ENV: import.meta.env.NODE_ENV || 'development',
} as const 
