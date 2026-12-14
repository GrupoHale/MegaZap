import bcrypt from 'bcrypt'
import { spawnSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { StringDecoder } from 'node:string_decoder'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { createInterface } from 'node:readline/promises'
import process from 'node:process'

const root = process.cwd()
const wranglerCli = resolve(root, 'node_modules', 'wrangler', 'bin', 'wrangler.js')
const remote = process.argv.includes('--remote')

function runWrangler(args) {
  const result = spawnSync(process.execPath, [wranglerCli, 'd1', 'execute', 'megazap-db', remote ? '--remote' : '--local', ...args], {
    cwd: root,
    encoding: 'utf8',
  })
  if (result.error) throw result.error
  if (result.status !== 0) throw new Error(result.stderr || `Wrangler encerrou com código ${result.status}.`)
  return result.stdout
}

function getRows(output) {
  const result = JSON.parse(output)
  const statements = Array.isArray(result) ? result : [result]
  return statements.flatMap((statement) => statement.results || [])
}

function escapeSql(value) {
  return `'${value.replace(/'/g, "''")}'`
}

function askHidden(prompt) {
  if (!process.stdin.isTTY || typeof process.stdin.setRawMode !== 'function') {
    throw new Error('Execute este comando em um terminal interativo para informar a senha com segurança.')
  }

  return new Promise((resolveAnswer, rejectAnswer) => {
    let value = ''
    let finished = false
    const decoder = new StringDecoder('utf8')

    process.stdout.write(prompt)
    process.stdin.setRawMode(true)
    process.stdin.resume()

    function finish(error) {
      if (finished) return
      finished = true
      process.stdin.removeListener('data', onData)
      process.stdin.setRawMode(false)
      process.stdin.pause()
      process.stdout.write('\n')
      if (error) rejectAnswer(error)
      else resolveAnswer(value)
    }

    function onData(chunk) {
      for (const character of decoder.write(chunk)) {
        if (character === '\u0003') {
          finish(new Error('Operação cancelada.'))
          return
        }
        if (character === '\r' || character === '\n') {
          finish()
          return
        }
        if (character === '\u0008' || character === '\u007f') {
          const characters = Array.from(value)
          if (characters.length) {
            characters.pop()
            value = characters.join('')
            process.stdout.write('\b \b')
          }
          continue
        }
        if (character >= ' ') {
          value += character
          process.stdout.write('*')
        }
      }
    }

    process.stdin.on('data', onData)
  })
}

async function main() {
  console.info(`Banco alvo: D1 ${remote ? 'remoto' : 'local'}.`)
  if (!process.stdin.isTTY || typeof process.stdin.setRawMode !== 'function') {
    throw new Error('Execute este comando em um terminal interativo para informar a senha com segurança.')
  }

  const existingUsers = getRows(runWrangler(['--command', 'SELECT id FROM users LIMIT 1', '--json']))
  if (existingUsers.length) throw new Error('Já existe um usuário no banco. O primeiro administrador só pode ser criado uma vez.')

  const readline = createInterface({ input: process.stdin, output: process.stdout })
  let name
  let email
  try {
    name = (await readline.question('Nome do administrador: ')).trim().slice(0, 100)
    email = (await readline.question('E-mail do administrador: ')).trim().toLowerCase()
  } finally {
    readline.close()
  }

  if (!name) throw new Error('O nome do administrador é obrigatório.')
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new Error('Informe um endereço de e-mail válido.')
  }

  const password = await askHidden('Senha (mínimo 12 caracteres; será exibida como *): ')
  const confirmation = await askHidden('Confirme a senha (será exibida como *): ')
  const passwordBytes = new TextEncoder().encode(password).length
  if (password !== confirmation) throw new Error('As senhas não conferem.')
  if (passwordBytes < 12 || passwordBytes > 72) throw new Error('A senha deve ter entre 12 e 72 bytes.')

  const id = randomUUID()
  const now = Date.now()
  const passwordHash = await bcrypt.hash(password, 12)
  const sql = `
    INSERT INTO users (id, name, email, password_hash, role, is_active, created_at, updated_at)
    SELECT ${escapeSql(id)}, ${escapeSql(name)}, ${escapeSql(email)}, ${escapeSql(passwordHash)}, 'admin', 1, ${now}, ${now}
    WHERE NOT EXISTS (SELECT 1 FROM users LIMIT 1);
  `
  const directory = await mkdtemp(join(tmpdir(), 'megazap-admin-'))
  const sqlFile = join(directory, 'create-admin.sql')

  try {
    await writeFile(sqlFile, sql, { encoding: 'utf8', mode: 0o600 })
    runWrangler(['--file', sqlFile])
  } finally {
    await rm(directory, { recursive: true, force: true })
  }

  const createdUsers = getRows(runWrangler([
    '--command',
    `SELECT id FROM users WHERE id = ${escapeSql(id)} AND role = 'admin'`,
    '--json',
  ]))
  if (!createdUsers.length) throw new Error('O administrador não foi criado. Verifique se outro usuário foi cadastrado durante a configuração.')

  console.info(`Administrador ${email} criado no D1 ${remote ? 'remoto' : 'local'}.`)
}

main().catch((error) => {
  console.error(`Não foi possível criar o administrador: ${error.message}`)
  process.exitCode = 1
})
