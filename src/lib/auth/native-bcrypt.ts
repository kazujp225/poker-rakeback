export async function comparePassword(password: string, hash: string) {
  const bcrypt = await import("bcrypt")
  return bcrypt.compare(password, hash)
}

export async function hashPassword(password: string, rounds: number) {
  const bcrypt = await import("bcrypt")
  return bcrypt.hash(password, rounds)
}
