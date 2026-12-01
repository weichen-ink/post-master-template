import { lookup } from 'node:dns/promises';
import { request as httpRequest } from 'node:http';
import type { IncomingMessage } from 'node:http';
import { request as httpsRequest } from 'node:https';
import { BlockList, isIP } from 'node:net';

const blocked = new BlockList();
for (const [network, bits] of [
    ['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8],
    ['169.254.0.0', 16], ['172.16.0.0', 12], ['192.0.0.0', 24], ['192.0.2.0', 24],
    ['192.88.99.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15], ['198.51.100.0', 24],
    ['203.0.113.0', 24], ['224.0.0.0', 3],
] as const) {
    blocked.addSubnet(network, bits, 'ipv4');
}
for (const [network, bits] of [
    ['2001::', 23], ['2001:db8::', 32], ['2002::', 16], ['3fff::', 20],
] as const) {
    blocked.addSubnet(network, bits, 'ipv6');
}
const globalV6 = new BlockList();
globalV6.addSubnet('2000::', 3, 'ipv6');

export function isPublicAddress(address: string): boolean {
    const family = isIP(address);
    if (family === 4) return !blocked.check(address, 'ipv4');
    if (family === 6) return globalV6.check(address, 'ipv6') && !blocked.check(address, 'ipv6');
    return false;
}

export function isSafePublicHttpUrl(rawUrl: string): boolean {
    try {
        const url = new URL(rawUrl);
        const host = url.hostname.replace(/^\[|\]$/g, '').replace(/\.$/, '').toLowerCase();
        if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) return false;
        if (isIP(host)) return isPublicAddress(host);
        return host.includes('.') && !/(?:^|\.)(localhost|local|internal|onion|lan|home\.arpa)$/.test(host);
    } catch {
        return false;
    }
}

interface PublicFetchOptions {
    headers?: Record<string, string>;
    timeoutMs?: number;
    maxBytes?: number;
}

async function resolvePublicAddresses(host: string, signal: AbortSignal) {
    const family = isIP(host);
    if (family) return [{ address: host, family }];
    return new Promise<Array<{ address: string; family: number }>>((resolve, reject) => {
        const abort = () => reject(signal.reason);
        signal.addEventListener('abort', abort, { once: true });
        lookup(host, { all: true })
            .then(resolve, reject)
            .finally(() => signal.removeEventListener('abort', abort));
    });
}

async function requestPublicUrl(url: URL, headers: Record<string, string>, signal: AbortSignal): Promise<IncomingMessage> {
    signal.throwIfAborted();
    if (!isSafePublicHttpUrl(url.href)) throw new Error('URL must point to a public HTTP(S) host.');
    const host = url.hostname.replace(/^\[|\]$/g, '');
    const addresses = await resolvePublicAddresses(host, signal);
    if (addresses.length === 0 || addresses.some(({ address }) => !isPublicAddress(address))) {
        throw new Error('Host did not resolve exclusively to public addresses.');
    }
    const { address, family } = addresses[0];
    signal.throwIfAborted();
    const request = url.protocol === 'https:' ? httpsRequest : httpRequest;
    return new Promise((resolve, reject) => {
        request(url, {
            agent: false,
            family,
            headers: { ...headers, 'Accept-Encoding': 'identity' },
            signal,
            // Connect to the validated address while retaining the original Host and TLS name.
            lookup: (_hostname, _options, callback) => callback(null, address, family),
        }, resolve).on('error', reject).end();
    });
}

export async function fetchPublicResource(rawUrl: string, {
    headers = {},
    timeoutMs = 10_000,
    maxBytes = 10 * 1024 * 1024,
}: PublicFetchOptions = {}): Promise<Response> {
    const signal = AbortSignal.timeout(timeoutMs);
    let url = new URL(rawUrl);
    for (let hop = 0; hop <= 5; hop++) {
        const response = await requestPublicUrl(url, headers, signal);
        const status = response.statusCode ?? 502;
        const redirect = response.headers.location;
        if (status >= 300 && status < 400 && redirect) {
            response.destroy();
            url = new URL(redirect, url);
            continue;
        }
        try {
            // HTTP can omit the length or send an inaccurate value.
            if (Number(response.headers['content-length']) > maxBytes) {
                throw new Error('Remote response exceeds the size limit.');
            }
            if (response.headers['content-encoding'] && response.headers['content-encoding'] !== 'identity') {
                throw new Error('Unexpected compression in the remote response.');
            }
            const chunks: Buffer[] = [];
            let total = 0;
            for await (const chunk of response) {
                total += chunk.byteLength;
                if (total > maxBytes) throw new Error('Remote response exceeds the size limit.');
                chunks.push(chunk);
            }
            const resultHeaders = new Headers();
            for (const [key, value] of Object.entries(response.headers)) {
                if (typeof value === 'string') resultHeaders.set(key, value);
            }
            return new Response([204, 205, 304].includes(status) ? null : new Uint8Array(Buffer.concat(chunks)), {
                status,
                headers: resultHeaders,
            });
        } finally {
            response.destroy();
        }
    }
    throw new Error('Too many redirects for the remote resource.');
}
