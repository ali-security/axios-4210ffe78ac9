import assert from 'assert';
import http from 'http';
import axios from '../../../index.js';
import resolveConfig from '../../../lib/helpers/resolveConfig.js';
import httpAdapter from '../../../lib/adapters/http.js';

// Read-side prototype pollution gadgets for the bodyless method aliases, the
// top-level `params`/`paramsSerializer` reads and nested option objects (`auth`,
// `paramsSerializer`). Axios does not create the pollution; these tests pin
// that an already polluted Object.prototype cannot change what a request sends.

const pollute = (values, fn) => {
  const keys = Object.keys(values);

  keys.forEach((key) => {
    Object.defineProperty(Object.prototype, key, {
      value: values[key],
      configurable: true,
      writable: true,
      enumerable: false
    });
  });

  const restore = () => keys.forEach((key) => delete Object.prototype[key]);

  let result;

  try {
    result = fn();
  } catch (err) {
    restore();
    throw err;
  }

  if (result && typeof result.then === 'function') {
    return result.then(
      (value) => { restore(); return value; },
      (err) => { restore(); throw err; }
    );
  }

  restore();

  return result;
};

const withServer = async (handler, fn) => {
  const server = http.createServer(handler);

  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));

  try {
    return await fn('http://127.0.0.1:' + server.address().port);
  } finally {
    server.closeAllConnections && server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
  }
};

const capturingAdapter = (captured) => (config) => {
  captured.config = config;

  return Promise.resolve({
    data: '',
    status: 200,
    statusText: 'OK',
    headers: {},
    config,
    request: {}
  });
};

// A config object as the http adapter receives it when it is called with a
// plain object (e.g. a request interceptor returning `{...config}`).
const plainAdapterConfig = (url, extra) => Object.assign({
  method: 'get',
  url,
  headers: {},
  proxy: false,
  maxRedirects: 0,
  maxContentLength: -1,
  maxBodyLength: -1,
  timeout: 0
}, extra);

// resolveConfig builds the Basic header with btoa, a global only from Node 16 on
// (the browser and fetch adapters that call it run where btoa exists).
const skipWithoutBtoa = (ctx) => {
  if (typeof btoa !== 'function') {
    ctx.skip();
  }
};

describe('core::nested option pollution', function () {
  describe('bodyless method aliases', function () {
    ['get', 'delete', 'head', 'options'].forEach((method) => {
      it('should not read an inherited data value for axios.' + method + '()', async function () {
        const captured = {};

        await pollute({ data: 'EVILBODY' }, () =>
          axios[method]('http://localhost/x', { adapter: capturingAdapter(captured) })
        );

        assert.strictEqual(captured.config.data, undefined);
      });

      it('should not read an inherited data value for instance.' + method + '() without a config', async function () {
        const captured = {};
        const instance = axios.create({ adapter: capturingAdapter(captured) });

        await pollute({ data: 'EVILBODY' }, () => instance[method]('http://localhost/x'));

        assert.strictEqual(captured.config.data, undefined);
      });
    });

    it('should still pass an own data value on bodyless aliases', async function () {
      const captured = {};

      await axios.delete('http://localhost/x', { data: { own: 1 }, adapter: capturingAdapter(captured) });

      // JSON-transformed by transformRequest before it reaches the adapter
      assert.strictEqual(captured.config.data, '{"own":1}');
    });
  });

  describe('params and paramsSerializer', function () {
    it('should not append inherited params in resolveConfig', function () {
      const resolved = pollute({ params: { injected: 'yes' } }, () =>
        resolveConfig({ url: '/api', method: 'get' })
      );

      assert.strictEqual(resolved.url, '/api');
    });

    it('should not invoke an inherited paramsSerializer in resolveConfig', function () {
      let serializerInvoked = false;

      const resolved = pollute({
        paramsSerializer: function polluted() {
          serializerInvoked = true;
          return 'injected=yes';
        }
      }, () => resolveConfig({ url: '/api', method: 'get', params: { legit: 'true' } }));

      assert.strictEqual(serializerInvoked, false);
      assert.strictEqual(resolved.url, '/api?legit=true');
    });

    it('should keep honoring own params and paramsSerializer in resolveConfig', function () {
      const resolved = resolveConfig({
        url: '/api',
        method: 'get',
        params: { a: 1 },
        paramsSerializer: { serialize: () => 'mine=1' }
      });

      assert.strictEqual(resolved.url, '/api?mine=1');
    });

    it('should not append inherited params when the http adapter receives a plain config', async function () {
      const response = await withServer((req, res) => res.end(req.url), (baseURL) =>
        pollute({ params: { injected: 'yes' } }, () =>
          httpAdapter(plainAdapterConfig(baseURL + '/direct'))
        )
      );

      assert.strictEqual(response.data, '/direct');
    });

    it('should not invoke an inherited paramsSerializer when the http adapter receives a plain config', async function () {
      let serializerInvoked = false;

      const response = await withServer((req, res) => res.end(req.url), (baseURL) =>
        pollute({
          paramsSerializer: function polluted() {
            serializerInvoked = true;
            return 'injected=1';
          }
        }, () => httpAdapter(plainAdapterConfig(baseURL + '/direct', { params: { value: 'a b' } })))
      );

      assert.strictEqual(serializerInvoked, false);
      assert.strictEqual(response.data, '/direct?value=a+b');
    });

    it('should keep honoring own params in the http adapter', async function () {
      const response = await withServer((req, res) => res.end(req.url), (baseURL) =>
        httpAdapter(plainAdapterConfig(baseURL + '/direct', { params: { value: 'a b' } }))
      );

      assert.strictEqual(response.data, '/direct?value=a+b');
    });
  });

  describe('auth', function () {
    const basic = (username, password) => 'Basic ' + Buffer.from(username + ':' + password).toString('base64');

    it('should ignore inherited username/password for an empty auth object in resolveConfig', function () {
      skipWithoutBtoa(this);

      const clean = resolveConfig({ url: 'http://localhost/x', auth: {} }).headers.get('Authorization');

      const polluted = pollute({ username: 'evil', password: 'pw' }, () =>
        resolveConfig({ url: 'http://localhost/x', auth: {} }).headers.get('Authorization')
      );

      assert.strictEqual(polluted, clean);
      assert.notStrictEqual(polluted, basic('evil', 'pw'));
    });

    it('should keep honoring own username/password in resolveConfig', function () {
      skipWithoutBtoa(this);

      const header = pollute({ username: 'evil', password: 'pw' }, () =>
        resolveConfig({ url: 'http://localhost/x', auth: { username: 'me', password: 'secret' } })
          .headers.get('Authorization')
      );

      assert.strictEqual(header, basic('me', 'secret'));
    });

    it('should ignore inherited username/password for an empty auth object in the http adapter', async function () {
      const seen = [];
      const server = http.createServer((req, res) => {
        seen.push(req.headers.authorization);
        res.end('ok');
      });

      await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));

      try {
        const url = 'http://127.0.0.1:' + server.address().port + '/';

        await axios.get(url, { proxy: false, auth: {} });

        await pollute({ username: 'evil', password: 'pw' }, () =>
          axios.get(url, { proxy: false, auth: {} })
        );
      } finally {
        await new Promise((resolve) => server.close(resolve));
      }

      assert.strictEqual(seen.length, 2);
      assert.strictEqual(seen[1], seen[0]);
      assert.notStrictEqual(seen[1], basic('evil', 'pw'));
    });

    it('should ignore inherited username/password for an empty auth object in the fetch adapter', async function () {
      if (typeof fetch !== 'function') {
        this.skip();
      }

      const response = await withServer((req, res) => res.end(req.headers.authorization), (baseURL) =>
        pollute({ username: 'evil', password: 'pw' }, () =>
          axios.get(baseURL + '/', { adapter: 'fetch', auth: {} })
        )
      );

      assert.strictEqual(response.data, 'Basic Og==');
    });
  });

  describe('paramsSerializer', function () {
    it('should ignore an inherited serialize function for an empty paramsSerializer object', function () {
      const uri = pollute({ serialize: () => 'evil=1' }, () =>
        axios.getUri({ url: '/x', params: { a: 1 }, paramsSerializer: {} })
      );

      assert.strictEqual(uri, '/x?a=1');
    });

    it('should ignore an inherited encode function for an empty paramsSerializer object', function () {
      const uri = pollute({ encode: () => 'EVIL' }, () =>
        axios.getUri({ url: '/x', params: { a: 1 }, paramsSerializer: {} })
      );

      assert.strictEqual(uri, '/x?a=1');
    });

    it('should ignore an inherited serialize function in the http adapter', async function () {
      const response = await withServer((req, res) => res.end(req.url), (baseURL) =>
        pollute({ serialize: () => 'evil=1' }, () =>
          axios.get(baseURL + '/x', { proxy: false, params: { a: 1 }, paramsSerializer: {} })
        )
      );

      assert.strictEqual(response.data, '/x?a=1');
    });

    it('should keep honoring an own serialize function', function () {
      const uri = axios.getUri({
        url: '/x',
        params: { a: 1 },
        paramsSerializer: { serialize: () => 'mine=1' }
      });

      assert.strictEqual(uri, '/x?mine=1');
    });
  });
});
