import fs from 'fs/promises'
import path from 'path'
import { logger } from '../config/logger'

const DATA_DIR = path.resolve(process.cwd(), 'src', 'data')

/**
 * Asegura que el directorio de datos exista.
 */
async function ensureDataDir(): Promise<void> {
  await fs.mkdir(DATA_DIR, { recursive: true })
}

/**
 * Lee un archivo JSON del directorio de datos.
 * Devuelve el valor por defecto si el archivo no existe.
 */
export async function readJsonFile<T>(filename: string, defaultValue: T): Promise<T> {
  await ensureDataDir()
  const filepath = path.join(DATA_DIR, filename)
  try {
    const content = await fs.readFile(filepath, 'utf-8')
    return JSON.parse(content) as T
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
      return defaultValue
    }
    logger.error({ filepath, error }, 'Error leyendo archivo JSON')
    throw error
  }
}

/**
 * Escribe datos en un archivo JSON del directorio de datos.
 * Crea el archivo si no existe, lo sobreescribe si existe.
 */
export async function writeJsonFile<T>(filename: string, data: T): Promise<void> {
  await ensureDataDir()
  const filepath = path.join(DATA_DIR, filename)
  const content = JSON.stringify(data, null, 2)
  await fs.writeFile(filepath, content, 'utf-8')
  logger.debug({ filepath, records: Array.isArray(data) ? data.length : 1 }, 'JSON guardado')
}

/**
 * Append de nuevos items a un archivo JSON que contiene un array.
 * Deduplica por una key dada.
 */
export async function appendToJsonFile<T extends Record<string, unknown>>(
  filename: string,
  newItems: T[],
  dedupKey: keyof T,
): Promise<{ added: number; total: number }> {
  const existing = await readJsonFile<T[]>(filename, [])
  const existingKeys = new Set(existing.map((item) => String(item[dedupKey])))

  const toAdd = newItems.filter((item) => !existingKeys.has(String(item[dedupKey])))
  const merged = [...existing, ...toAdd]

  await writeJsonFile(filename, merged)

  return { added: toAdd.length, total: merged.length }
}
