/**
 * Reverse-RPC transport for Executa Protocol v2.0 (JSON-RPC 2.0 over stdio).
 * Uses AsyncLocalStorage so concurrent `invoke` handlers always correlate their
 * outgoing `credentials/*`, `agent/complete`, and `storage/*` calls back to the
 * owning `params.context.invoke_id`.
 */
import crypto from "node:crypto";
import { AsyncLocalStorage } from "node:async_hooks";

const currentInvoke = new AsyncLocalStorage();

export function bindInvoke(params, fn) {
  const ctx = params && typeof params === "object" && params.context && typeof params.context === "object"
    ? params.context
    : {};
  const invokeId = ctx.invoke_id ?? params?.invoke_id ?? null;
  const deadlineMs = Number.isFinite(Number(ctx.deadline_ms)) ? Math.trunc(Number(ctx.deadline_ms)) : null;
  return currentInvoke.run({ invokeId, deadlineMs }, fn);
}

export function remainingTimeoutMs(fallbackMs) {
  const store = currentInvoke.getStore();
  if (!store?.deadlineMs) return fallbackMs;
  const left = store.deadlineMs - Date.now() - 1000;
  return Math.max(1000, Math.min(fallbackMs, left));
}

function attachInvokeContext(params) {
  const store = currentInvoke.getStore();
  if (!store?.invokeId) return params;
  return {
    ...params,
    context: { ...(params.context ?? {}), invoke_id: store.invokeId },
  };
}

export class ReverseRpcError extends Error {
  constructor(code, message, data = {}) {
    super(message);
    this.name = "ReverseRpcError";
    this.code = code;
    this.data = data;
  }
}

export class ReverseRpcClient {
  constructor(writeFrame) {
    this._writeFrame = writeFrame;
    this._pending = new Map();
    this._disabledReason = null;
  }

  disable(reason) {
    this._disabledReason = reason;
  }

  get disabledReason() {
    return this._disabledReason;
  }

  dispatchResponse(msg) {
    if (!msg || typeof msg !== "object" || "method" in msg || msg.id == null) return false;
    const pending = this._pending.get(msg.id);
    if (!pending) return false;
    this._pending.delete(msg.id);
    clearTimeout(pending.timer);
    if (msg.error) {
      pending.reject(
        new ReverseRpcError(
          Number(msg.error.code) || -32603,
          String(msg.error.message || "Reverse RPC failed"),
          msg.error.data || {}
        )
      );
    } else {
      pending.resolve(msg.result ?? {});
    }
    return true;
  }

  call(method, params = {}, timeoutMs = 30_000) {
    if (this._disabledReason) {
      return Promise.reject(new ReverseRpcError(-32008, this._disabledReason));
    }
    const effectiveTimeout = remainingTimeoutMs(timeoutMs);
    const id = crypto.randomUUID();
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        if (this._pending.delete(id)) {
          reject(new ReverseRpcError(-32005, `${method} timed out after ${effectiveTimeout}ms`));
        }
      }, effectiveTimeout);
      this._pending.set(id, { resolve, reject, timer });
      try {
        this._writeFrame({
          jsonrpc: "2.0",
          id,
          method,
          params: attachInvokeContext(params),
        });
      } catch (err) {
        clearTimeout(timer);
        this._pending.delete(id);
        reject(err);
      }
    });
  }

  listAccounts(provider = "google") {
    return this.call("credentials/listAccounts", { provider }, 30_000);
  }

  getToken(provider = "google", accountId = null) {
    const params = { provider };
    if (accountId) params.account_id = accountId;
    return this.call("credentials/getToken", params, 30_000);
  }

  agentComplete(payload, timeoutMs = 110_000) {
    const clean = Object.fromEntries(Object.entries(payload).filter(([, v]) => v !== undefined));
    return this.call("agent/complete", clean, timeoutMs);
  }

  storageGet(key, scope = "app") {
    return this.call("storage/get", { key, scope }, 15_000);
  }

  storageSet(key, value, { scope = "app", if_match, ttl_seconds } = {}) {
    const params = { key, value, scope };
    if (if_match != null) params.if_match = if_match;
    if (ttl_seconds != null) params.ttl_seconds = ttl_seconds;
    return this.call("storage/set", params, 15_000);
  }
}
