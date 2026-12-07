import { errorResponse, fetchGupshupTemplates, json } from '../_lib/inbox.js'

export async function onRequestGet({ env }) {
  try {
    const templates = await fetchGupshupTemplates(env)
    return json({ templates })
  } catch (error) {
    return errorResponse(error)
  }
}
