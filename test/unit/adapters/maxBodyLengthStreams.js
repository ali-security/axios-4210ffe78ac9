import assert from 'assert';
import http from 'http';
import {Readable} from 'stream';
import axios from '../../../index.js';
import utils from '../../../lib/utils.js';

// maxBodyLength must also bound streamed uploads on the fetch adapter
// (live ReadableStream bodies whose size cannot be known up front).

const CHUNK = 1024;

const chunkReadable = (count) => {
  let sent = 0;

  return new Readable({
    read() {
      this.push(sent++ < count ? Buffer.alloc(CHUNK, 97) : null);
    }
  });
};

const listen = (server) => new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const close = (server) => new Promise((resolve) => {
  server.closeAllConnections && server.closeAllConnections();
  server.close(resolve);
});
const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const okResponse = () => ({
  headers: {},
  status: 200,
  statusText: 'OK',
  text: async () => 'ok'
});

describe('adapters::maxBodyLength on streamed uploads', function () {
  describe('fetch adapter', function () {
    let server;
    let received;

    before(function () {
      if (typeof fetch !== 'function' || typeof ReadableStream !== 'function') {
        this.skip();
      }
    });

    beforeEach(async function () {
      received = 0;
      server = http.createServer((req, res) => {
        req.on('data', (chunk) => {
          received += chunk.length;
        });
        req.on('end', () => res.end('ok'));
        req.on('error', () => {});
      });

      await listen(server);
    });

    afterEach(async function () {
      await close(server);
    });

    const readableStream = (count) => {
      let sent = 0;

      return new ReadableStream({
        pull(controller) {
          if (sent++ < count) {
            controller.enqueue(new Uint8Array(CHUNK).fill(97));
          } else {
            controller.close();
          }
        }
      });
    };

    it('should not transmit a live ReadableStream body larger than maxBodyLength', async function () {
      const url = 'http://127.0.0.1:' + server.address().port + '/';

      await assert.rejects(
        axios.post(url, readableStream(2048), {
          adapter: 'fetch',
          maxBodyLength: CHUNK,
          headers: {'Content-Type': 'application/octet-stream'}
        }),
        (err) => {
          // ERR_BAD_REQUEST when the stream is counted, ERR_NOT_SUPPORT on a runtime
          // whose fetch cannot take stream bodies (fail closed, never an unbounded upload).
          assert.ok(['ERR_BAD_REQUEST', 'ERR_NOT_SUPPORT'].includes(err.code), 'unexpected code ' + err.code);
          return true;
        }
      );

      await delay(100);

      assert.ok(received < 2048 * CHUNK, 'the oversized stream must not be fully transmitted, got ' + received);
    });

    it('should not transmit a Node.js Readable body larger than maxBodyLength', async function () {
      const url = 'http://127.0.0.1:' + server.address().port + '/';

      await assert.rejects(
        axios.post(url, chunkReadable(2048), {
          adapter: 'fetch',
          maxBodyLength: CHUNK,
          headers: {'Content-Type': 'application/octet-stream'}
        }),
        (err) => {
          assert.ok(['ERR_BAD_REQUEST', 'ERR_NOT_SUPPORT'].includes(err.code), 'unexpected code ' + err.code);
          return true;
        }
      );

      await delay(100);

      assert.ok(received < 2048 * CHUNK, 'the oversized stream must not be fully transmitted, got ' + received);
    });

    it('should allow a live ReadableStream body within maxBodyLength', async function () {
      const url = 'http://127.0.0.1:' + server.address().port + '/';

      let res;

      try {
        res = await axios.post(url, readableStream(16), {
          adapter: 'fetch',
          maxBodyLength: 64 * CHUNK,
          headers: {'Content-Type': 'application/octet-stream'}
        });
      } catch (err) {
        if (err.code === 'ERR_NOT_SUPPORT') {
          this.skip();
        }
        throw err;
      }

      assert.strictEqual(res.status, 200);
      assert.strictEqual(received, 16 * CHUNK);
    });

    it('should check the actual size of a known-size body, not an under-reported Content-Length', async function () {
      let fetchCalled = false;

      await assert.rejects(
        axios.post('http://127.0.0.1:' + server.address().port + '/', 'A'.repeat(2 * CHUNK), {
          adapter: 'fetch',
          maxBodyLength: CHUNK,
          headers: {
            'Content-Type': 'text/plain',
            'Content-Length': '10'
          },
          env: {
            async fetch() {
              fetchCalled = true;
              return okResponse();
            }
          }
        }),
        (err) => {
          assert.strictEqual(err.code, 'ERR_BAD_REQUEST');
          assert.strictEqual(err.message, 'Request body larger than maxBodyLength limit');
          return true;
        }
      );

      assert.strictEqual(fetchCalled, false, 'an oversized body must not be dispatched');
    });

    it('should enforce maxBodyLength with custom fetch when Request is unavailable', async function () {
      let bytesRead = 0;

      await assert.rejects(
        axios.post('http://127.0.0.1:' + server.address().port + '/', readableStream(2048), {
          adapter: 'fetch',
          maxBodyLength: CHUNK,
          headers: {
            'Content-Type': 'application/octet-stream',
            'Content-Length': '1'
          },
          env: {
            Request: null,
            async fetch(_url, options) {
              for await (const chunk of options.body) {
                bytesRead += chunk.byteLength;
              }
              return okResponse();
            }
          }
        }),
        (err) => {
          assert.strictEqual(err.code, 'ERR_BAD_REQUEST');
          assert.strictEqual(err.message, 'Request body larger than maxBodyLength limit');
          return true;
        }
      );

      assert.ok(bytesRead <= CHUNK, 'custom fetch read too many bytes; got ' + bytesRead);
    });

    it('should fail closed when Request does not support request streams', async function () {
      let fetchCalled = false;

      class NoStreamRequest {
        constructor(_url, init) {
          if (init && utils.isReadableStream(init.body)) {
            throw new TypeError('ReadableStream request bodies are unsupported');
          }
        }
      }

      await assert.rejects(
        axios.post('http://127.0.0.1:' + server.address().port + '/', Readable.from([Buffer.alloc(2 * CHUNK)]), {
          adapter: 'fetch',
          maxBodyLength: CHUNK,
          headers: {
            'Content-Type': 'application/octet-stream'
          },
          env: {
            Request: NoStreamRequest,
            Response: null,
            async fetch() {
              fetchCalled = true;
              return okResponse();
            }
          }
        }),
        (err) => {
          assert.strictEqual(err.code, 'ERR_NOT_SUPPORT');
          assert.strictEqual(
            err.message,
            'Stream request bodies are not supported by the current fetch implementation'
          );
          return true;
        }
      );

      assert.strictEqual(fetchCalled, false, 'fetch must not receive an unbounded stream body');
    });
  });
});
