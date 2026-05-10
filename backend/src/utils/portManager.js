/**
 * Lippid Port Manager
 *
 * Simple sequential port allocator with free-port checking.
 * Named export as specified in the prompt.
 *
 * For production use, prefer sessionManager's getFreePort() which
 * tracks allocations in the session registry and checks actual port
 * availability via a TCP probe.
 */

import { createServer } from 'net'

const PORT_MIN = 19000
const PORT_MAX = 19999

let nextPort = PORT_MIN

const allocated = new Set()

/**
 * Get the next available port in range [PORT_MIN, PORT_MAX].
 * Checks that the port is not already bound before returning it.
 *
 * @returns {Promise<number>}
 */
export async function getNextPort() {
  for (let tries = 0; tries < PORT_MAX - PORT_MIN + 1; tries++) {
    const port = nextPort
    nextPort = port >= PORT_MAX ? PORT_MIN : port + 1

    if (allocated.has(port)) continue
    if (await isPortAvailable(port)) {
      allocated.add(port)
      return port
    }
  }
  throw new Error(`No available ports in range ${PORT_MIN}–${PORT_MAX}`)
}

/**
 * Mark a port as free again.
 */
export function releasePort(port) {
  allocated.delete(port)
}

/**
 * Check if a port is available (not bound by any process).
 */
export function isPortAvailable(port) {
  return new Promise(resolve => {
    const srv = createServer()
    srv.once('error', () => resolve(false))
    srv.once('listening', () => { srv.close(); resolve(true) })
    srv.listen(port, '127.0.0.1')
  })
}
