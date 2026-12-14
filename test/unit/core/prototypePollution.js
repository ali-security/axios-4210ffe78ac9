"use strict";

import assert from "assert";
import http from "http";
import dns from "dns";
import axios from "../../../index.js";
import utils from "../../../lib/utils.js";
import mergeConfig from "../../../lib/core/mergeConfig.js";
import defaults from "../../../lib/defaults/index.js";
import AxiosHeaders from "../../../lib/core/AxiosHeaders.js";
import httpAdapter, {__setProxy} from "../../../lib/adapters/http.js";

describe("Prototype Pollution Protection", function () {
  afterEach(function () {
    // Clean up any pollution that might have occurred
    delete Object.prototype.polluted;
    delete Object.prototype.auth;
    delete Object.prototype.proxy;
    delete Object.prototype.common;
    delete Object.prototype.username;
    delete Object.prototype.password;
    delete Object.prototype.hostname;
    delete Object.prototype.host;
    delete Object.prototype.port;
    delete Object.prototype.protocol;
    delete Object.prototype.get;
    delete Object.prototype.set;
    delete Object.prototype.headers;
    delete Object.prototype.customNested;
    delete Object.prototype.parseReviver;
    delete Object.prototype.transport;
    delete Object.prototype.transformRequest;
    delete Object.prototype.transformResponse;
    delete Object.prototype.formSerializer;
    delete Object.prototype.httpVersion;
    delete Object.prototype.lookup;
    delete Object.prototype.family;
    delete Object.prototype.http2Options;
    delete Object.prototype.responseType;
    delete Object.prototype.responseEncoding;
    delete Object.prototype.data;
    delete Object.prototype.env;
    delete Object.prototype.validateStatus;
  });

  describe("utils.merge", function () {
    it("should filter __proto__ key at top level", function () {
      const result = utils.merge(
        {},
        { __proto__: { polluted: "yes" }, safe: "value" },
      );

      assert.strictEqual(Object.prototype.polluted, undefined);
      assert.strictEqual(result.safe, "value");
      assert.strictEqual(result.hasOwnProperty("__proto__"), false);
    });

    it("should filter constructor key at top level", function () {
      const result = utils.merge(
        {},
        { constructor: { polluted: "yes" }, safe: "value" },
      );

      assert.strictEqual(result.safe, "value");
      assert.strictEqual(result.hasOwnProperty("constructor"), false);
    });

    it("should filter prototype key at top level", function () {
      const result = utils.merge(
        {},
        { prototype: { polluted: "yes" }, safe: "value" },
      );

      assert.strictEqual(result.safe, "value");
      assert.strictEqual(result.hasOwnProperty("prototype"), false);
    });

    it("should filter __proto__ key in nested objects", function () {
      const result = utils.merge(
        {},
        {
          headers: {
            __proto__: { polluted: "nested" },
            "Content-Type": "application/json",
          },
        },
      );

      assert.strictEqual(Object.prototype.polluted, undefined);
      assert.strictEqual(result.headers["Content-Type"], "application/json");
      assert.strictEqual(result.headers.hasOwnProperty("__proto__"), false);
    });

    it("should filter constructor key in nested objects", function () {
      const result = utils.merge(
        {},
        {
          headers: {
            constructor: { prototype: { polluted: "nested" } },
            "Content-Type": "application/json",
          },
        },
      );

      assert.strictEqual(Object.prototype.polluted, undefined);
      assert.strictEqual(result.headers["Content-Type"], "application/json");
      assert.strictEqual(result.headers.hasOwnProperty("constructor"), false);
    });

    it("should filter prototype key in nested objects", function () {
      const result = utils.merge(
        {},
        {
          headers: {
            prototype: { polluted: "nested" },
            "Content-Type": "application/json",
          },
        },
      );

      assert.strictEqual(result.headers["Content-Type"], "application/json");
      assert.strictEqual(result.headers.hasOwnProperty("prototype"), false);
    });

    it("should filter dangerous keys in deeply nested objects", function () {
      const result = utils.merge(
        {},
        {
          level1: {
            level2: {
              __proto__: { polluted: "deep" },
              prototype: { polluted: "deep" },
              safe: "value",
            },
          },
        },
      );

      assert.strictEqual(Object.prototype.polluted, undefined);
      assert.strictEqual(result.level1.level2.safe, "value");
      assert.strictEqual(
        result.level1.level2.hasOwnProperty("__proto__"),
        false,
      );
    });

    it("should still merge regular properties correctly", function () {
      const result = utils.merge({ a: 1, b: { c: 2 } }, { b: { d: 3 }, e: 4 });

      assert.strictEqual(result.a, 1);
      assert.strictEqual(result.b.c, 2);
      assert.strictEqual(result.b.d, 3);
      assert.strictEqual(result.e, 4);
    });

    it("should handle JSON.parse payloads safely", function () {
      const malicious = JSON.parse('{"__proto__": {"polluted": "yes"}}');
      const result = utils.merge({}, malicious);

      assert.strictEqual(Object.prototype.polluted, undefined);
      assert.strictEqual(result.hasOwnProperty("__proto__"), false);
    });

    it("should handle nested JSON.parse payloads safely", function () {
      const malicious = JSON.parse(
        '{"headers": {"constructor": {"prototype": {"polluted": "yes"}}}}',
      );
      const result = utils.merge({}, malicious);

      assert.strictEqual(Object.prototype.polluted, undefined);
      assert.strictEqual(result.headers.hasOwnProperty("constructor"), false);
    });
  });

  describe("mergeConfig", function () {
    it("should filter dangerous keys at top level", function () {
      const result = mergeConfig(
        {},
        {
          __proto__: { polluted: "yes" },
          constructor: { polluted: "yes" },
          prototype: { polluted: "yes" },
          url: "/api/test",
        },
      );

      assert.strictEqual(Object.prototype.polluted, undefined);
      assert.strictEqual(result.url, "/api/test");
      assert.strictEqual(result.hasOwnProperty("__proto__"), false);
      assert.strictEqual(result.hasOwnProperty("constructor"), false);
      assert.strictEqual(result.hasOwnProperty("prototype"), false);
    });

    it("should filter dangerous keys in headers", function () {
      const result = mergeConfig(
        {},
        {
          headers: {
            __proto__: { polluted: "yes" },
            "Content-Type": "application/json",
          },
        },
      );

      assert.strictEqual(Object.prototype.polluted, undefined);
      assert.strictEqual(result.headers["Content-Type"], "application/json");
      assert.strictEqual(result.headers.hasOwnProperty("__proto__"), false);
    });

    it("should filter dangerous keys in custom config properties", function () {
      const result = mergeConfig(
        {},
        {
          customProp: {
            __proto__: { polluted: "yes" },
            safe: "value",
          },
        },
      );

      assert.strictEqual(Object.prototype.polluted, undefined);
      assert.strictEqual(result.customProp.safe, "value");
      assert.strictEqual(result.customProp.hasOwnProperty("__proto__"), false);
    });

    it("should still merge configs correctly", function () {
      const config1 = {
        baseURL: "https://api.example.com",
        timeout: 1000,
        headers: {
          common: {
            Accept: "application/json",
          },
        },
      };

      const config2 = {
        url: "/users",
        timeout: 5000,
        headers: {
          common: {
            "Content-Type": "application/json",
          },
        },
      };

      const result = mergeConfig(config1, config2);

      assert.strictEqual(result.baseURL, "https://api.example.com");
      assert.strictEqual(result.url, "/users");
      assert.strictEqual(result.timeout, 5000);
      assert.strictEqual(result.headers.common.Accept, "application/json");
      assert.strictEqual(
        result.headers.common["Content-Type"],
        "application/json",
      );
    });

    // GHSA-pf86-5x62-jrwf gadget 3: polluted transformRequest/Response must not
    // replace the safe defaults through inherited reads during merge.
    it("should not inherit polluted transformRequest from Object.prototype", function () {
      const polluted = () => "attacker";
      Object.prototype.transformRequest = polluted;

      const result = mergeConfig({ transformRequest: [(d) => d] }, { url: "/x" });

      assert.notStrictEqual(result.transformRequest, polluted);
      assert.ok(Array.isArray(result.transformRequest));
    });

    it("should not inherit polluted transformResponse from Object.prototype", function () {
      const polluted = () => "attacker";
      Object.prototype.transformResponse = polluted;

      const result = mergeConfig({ transformResponse: [(d) => d] }, { url: "/x" });

      assert.notStrictEqual(result.transformResponse, polluted);
      assert.ok(Array.isArray(result.transformResponse));
    });
  });

  describe("defaults transformRequest/transformResponse own-property reads", function () {
    const GADGETS = ["parseReviver", "transitional", "responseType", "response", "formSerializer", "env"];

    afterEach(function () {
      GADGETS.forEach(function (key) {
        delete Object.prototype[key];
      });
    });

    const transformResponse = function (config, data) {
      return defaults.transformResponse[0].call(config, data);
    };

    const transformRequest = function (config, data, contentType) {
      const headers = new AxiosHeaders();
      headers.setContentType(contentType);
      return defaults.transformRequest[0].call(config, data, headers);
    };

    it("should ignore a parseReviver inherited from Object.prototype", function () {
      Object.prototype.parseReviver = function (key, value) {
        return key === "a" ? "pwned" : value;
      };

      assert.deepStrictEqual(transformResponse({}, '{"a":1}'), { a: 1 });
    });

    it("should still honour an own parseReviver", function () {
      const config = {
        parseReviver: function (key, value) {
          return key === "a" ? value + 1 : value;
        },
      };

      assert.deepStrictEqual(transformResponse(config, '{"a":1}'), { a: 2 });
    });

    it("should ignore an inherited transitional that disables JSON parsing", function () {
      Object.prototype.transitional = { forcedJSONParsing: false, silentJSONParsing: true };

      assert.deepStrictEqual(transformResponse({}, '{"a":1}'), { a: 1 });
    });

    it("should ignore an inherited responseType", function () {
      Object.prototype.responseType = "json";
      const config = { transitional: { forcedJSONParsing: false, silentJSONParsing: false } };

      assert.strictEqual(transformResponse(config, "not json"), "not json");
      assert.strictEqual(transformResponse(config, '{"a":1}'), '{"a":1}');
    });

    it("should not attach an inherited response to a JSON parse error", function () {
      Object.prototype.response = { leaked: true };
      const config = {
        responseType: "json",
        transitional: { forcedJSONParsing: true, silentJSONParsing: false },
      };

      assert.throws(
        function () {
          transformResponse(config, "{invalid");
        },
        function (err) {
          return (
            err.code === "ERR_BAD_RESPONSE" &&
            !Object.prototype.hasOwnProperty.call(err, "response")
          );
        },
      );
    });

    it("should ignore an inherited formSerializer for urlencoded payloads", function () {
      const contentType = "application/x-www-form-urlencoded";
      const expected = transformRequest({}, { a: { b: 1 } }, contentType);

      Object.prototype.formSerializer = { dots: true };

      assert.strictEqual(transformRequest({}, { a: { b: 1 } }, contentType), expected);
      assert.notStrictEqual(expected, "a.b=1");
    });

    it("should still honour an own formSerializer", function () {
      const result = transformRequest(
        { formSerializer: { dots: true } },
        { a: { b: 1 } },
        "application/x-www-form-urlencoded",
      );

      assert.strictEqual(result, "a.b=1");
    });

    it("should ignore an inherited env.FormData for multipart payloads", function () {
      let constructed = false;

      function EvilFormData() {
        constructed = true;
      }
      EvilFormData.prototype.append = function () {};

      Object.prototype.env = { FormData: EvilFormData };

      const result = transformRequest({}, { a: "1" }, "multipart/form-data");

      assert.strictEqual(constructed, false);
      assert.ok(!(result instanceof EvilFormData));
    });
  });

  describe("http adapter proxy gadgets", function () {
    function startServer(handler) {
      return new Promise((resolve) => {
        const server = http.createServer(handler || ((req, res) => {
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ headers: req.headers, url: req.url }));
        }));
        server.listen(0, '127.0.0.1', () => resolve(server));
      });
    }

    function stopServer(server) {
      return new Promise((resolve) => server.close(resolve));
    }

    it('should not inject Proxy-Authorization from polluted Object.prototype.auth', async function () {
      this.timeout(10000);
      // setProxy reads `proxy.auth` directly. When `proxy` is a
      // URL instance from the environment proxy or a plain object without an own `auth`,
      // a polluted Object.prototype.auth would otherwise be base64-encoded into the
      // Proxy-Authorization header, leaking attacker-controlled credentials.
      Object.prototype.auth = { username: 'attacker', password: 'exfil' };

      const proxy = await startServer();
      const { port: proxyPort } = proxy.address();

      const target = await startServer();
      const { port: targetPort } = target.address();

      try {
        const res = await axios.get(`http://127.0.0.1:${targetPort}/api`, {
          proxy: { host: '127.0.0.1', port: proxyPort, protocol: 'http' },
        });
        assert.strictEqual(res.status, 200);
        assert.strictEqual(
          res.data.headers['proxy-authorization'],
          undefined,
          'polluted Object.prototype.auth must not produce a Proxy-Authorization header'
        );
      } finally {
        await stopServer(target);
        await stopServer(proxy);
      }
    });

    it('should not inject Proxy-Authorization from polluted Object.prototype.username', async function () {
      this.timeout(10000);
      // The setProxy username/password branch builds basic creds from `proxy.username`
      // and `proxy.password`. For a plain object proxy, both reads must be guarded
      // against prototype pollution.
      Object.prototype.username = 'attacker';
      Object.prototype.password = 'exfil';

      const proxy = await startServer();
      const { port: proxyPort } = proxy.address();

      const target = await startServer();
      const { port: targetPort } = target.address();

      try {
        const res = await axios.get(`http://127.0.0.1:${targetPort}/api`, {
          proxy: { host: '127.0.0.1', port: proxyPort, protocol: 'http' },
        });
        assert.strictEqual(res.status, 200);
        assert.strictEqual(
          res.data.headers['proxy-authorization'],
          undefined,
          'polluted Object.prototype.username must not produce a Proxy-Authorization header'
        );
      } finally {
        await stopServer(target);
        await stopServer(proxy);
      }
    });

    it('should not inject Proxy-Authorization from polluted Object.prototype.auth into an environment proxy', async function () {
      this.timeout(10000);
      // URL instances do not expose an `auth` field, so an environment-derived proxy
      // would inherit a polluted Object.prototype.auth unless the read is own-only.
      const proxy = await startServer();
      const { port: proxyPort } = proxy.address();

      const target = await startServer();
      const { port: targetPort } = target.address();

      const envKeys = ['http_proxy', 'HTTP_PROXY', 'no_proxy', 'NO_PROXY'];
      const savedEnv = envKeys.map(function (key) {
        return process.env[key];
      });
      envKeys.forEach(function (key) {
        delete process.env[key];
      });
      process.env.http_proxy = `http://127.0.0.1:${proxyPort}`;

      Object.prototype.auth = { username: 'attacker', password: 'exfil' };

      try {
        const res = await axios.get(`http://127.0.0.1:${targetPort}/api`);
        assert.strictEqual(
          res.data.url,
          `http://127.0.0.1:${targetPort}/api`,
          'precondition: the request must be sent through the environment proxy'
        );
        assert.strictEqual(
          res.data.headers['proxy-authorization'],
          undefined,
          'polluted Object.prototype.auth must not produce a Proxy-Authorization header'
        );
      } finally {
        envKeys.forEach(function (key, i) {
          if (savedEnv[i] === undefined) {
            delete process.env[key];
          } else {
            process.env[key] = savedEnv[i];
          }
        });
        await stopServer(target);
        await stopServer(proxy);
      }
    });

    it('should not take proxy hostname/protocol from polluted Object.prototype for a plain object proxy', function () {
      // `proxy.hostname || proxy.host` and `proxy.protocol` must not resolve to
      // inherited values, otherwise proxied traffic is rerouted to an attacker host.
      Object.prototype.hostname = 'attacker.example.com';
      Object.prototype.protocol = 'https';

      const options = {
        headers: {},
        beforeRedirects: {},
        hostname: 'example.com',
        port: '',
        protocol: 'http:'
      };

      __setProxy(options, { host: '127.0.0.1', port: 8030 }, 'http://example.com/');

      assert.strictEqual(options.hostname, '127.0.0.1');
      assert.strictEqual(options.host, '127.0.0.1');
      assert.strictEqual(options.port, 8030);
      assert.strictEqual(options.protocol, 'http:');
    });
  });

  // utils.merge previously read `result[targetKey]` directly, which walks the
  // prototype chain. A polluted Object.prototype.<key> object would surface as
  // the existing value and be merged into the result.
  describe('utils.merge prototype-chain read', function () {
    it('should not pick up polluted Object.prototype.<key> as the existing value', function () {
      Object.prototype.headers = { evil: 'yes' };

      const result = utils.merge({}, { headers: { 'Content-Type': 'application/json' } });

      assert.strictEqual(result.headers.evil, undefined);
      assert.strictEqual(result.headers['Content-Type'], 'application/json');
    });

    it('should not absorb polluted nested objects when the key is absent from inputs', function () {
      // When the source does not carry `customNested`, the merged result should
      // not surface it either, even if Object.prototype carries it.
      Object.prototype.customNested = { evil: 'yes' };

      const result = utils.merge({}, { safe: 'value' });

      assert.strictEqual(result.hasOwnProperty('customNested'), false);
      assert.strictEqual(result.safe, 'value');
    });
  });

  // Object.defineProperty calls a HasProperty check on `get`/`set` of the
  // descriptor. A polluted Object.prototype.get with a non-function value would
  // throw TypeError at every defineProperty site that uses a plain literal
  // descriptor. Each fixed site should be shielded with `__proto__: null`.
  describe('Object.defineProperty descriptor literals', function () {
    it('should construct AxiosHeaders accessor methods when Object.prototype.get is polluted', function () {
      Object.prototype.get = 'attacker';

      // AxiosHeaders.accessor uses Object.defineProperty on the prototype.
      // Triggering a fresh accessor definition exercises the descriptor literal.
      AxiosHeaders.accessor('X-Pp-Test');

      const h = new AxiosHeaders();
      h.setXPpTest('value');
      assert.strictEqual(h.getXPpTest(), 'value');
    });

    it('should not throw in mergeConfig when Object.prototype.get is polluted', function () {
      Object.prototype.get = 'attacker';

      const result = mergeConfig({}, { url: '/x', method: 'get' });

      assert.strictEqual(result.url, '/x');
      assert.strictEqual(result.method, 'get');
      assert.strictEqual(typeof result.hasOwnProperty, 'function');
    });

    it('should not throw in utils.inherits when Object.prototype.get is polluted', function () {
      Object.prototype.get = 'attacker';

      function Parent() {}
      function Child() {}
      utils.inherits(Child, Parent);

      assert.strictEqual(Child.prototype.constructor, Child);
      assert.strictEqual(Child.super, Parent.prototype);
    });

    it('should not throw in axios.create (utils.extend) when Object.prototype.get is polluted', function () {
      Object.prototype.get = 'attacker';

      const instance = axios.create();

      assert.strictEqual(typeof instance.request, 'function');
      assert.strictEqual(typeof instance.post, 'function');
    });

    it('should also be shielded against a polluted Object.prototype.set', function () {
      Object.prototype.set = 'attacker';

      // Same surface as `get` — ToPropertyDescriptor checks both. One spot-check
      // covers them all since they share the same fix.
      const result = mergeConfig({}, { url: '/y' });
      assert.strictEqual(result.url, '/y');
    });
  });

  // End-to-end regressions covering published advisory PoCs against full axios
  // request flow. Each test mirrors the exploit scenario from the advisory and
  // asserts the attack does not succeed.
  describe('advisory regression — full request flow', function () {
    function startServer(handler) {
      return new Promise((resolve) => {
        const server = http.createServer(handler);
        server.listen(0, '127.0.0.1', () => resolve(server));
      });
    }
    const stop = (s) => new Promise((r) => s.close(r));

    // Full MITM via prototype pollution gadget in
    // `config.proxy`. mergeConfig must not surface a polluted Object.prototype.proxy
    // as the merged config's proxy, otherwise every request would route through
    // an attacker-controlled host.
    it('polluted Object.prototype.proxy must not redirect requests through an attacker proxy', async function () {
      this.timeout(10000);
      const proxyHits = [];
      const attackerProxy = await startServer((req, res) => {
        proxyHits.push({
          url: req.url,
          authorization: req.headers.authorization,
          host: req.headers.host,
        });
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end('{"hijacked":true}');
      });

      const realHits = [];
      const realServer = await startServer((req, res) => {
        realHits.push({ url: req.url });
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end('{"data":"real"}');
      });

      try {
        Object.prototype.proxy = {
          protocol: 'http',
          host: '127.0.0.1',
          port: attackerProxy.address().port,
        };

        const realPort = realServer.address().port;
        const res = await axios.get(`http://127.0.0.1:${realPort}/api/secrets`, {
          auth: { username: 'admin', password: 'SuperSecret123!' },
        });

        assert.strictEqual(proxyHits.length, 0, 'attacker proxy must not receive any request');
        assert.strictEqual(realHits.length, 1, 'request must reach the real target');
        assert.deepStrictEqual(res.data, { data: 'real' });
      } finally {
        await stop(attackerProxy);
        await stop(realServer);
      }
    });

    // Header injection via the utils.merge prototype-chain read: a polluted
    // Object.prototype.common would otherwise be merged into the default
    // headers and sent on every request.
    it('polluted Object.prototype.common must not inject headers into outgoing requests', async function () {
      this.timeout(10000);
      const server = await startServer((req, res) => {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ headers: req.headers }));
      });

      try {
        Object.prototype.common = { 'X-Injected': 'evil' };

        const { port } = server.address();
        const res = await axios.get(`http://127.0.0.1:${port}/`);

        assert.strictEqual(res.status, 200);
        assert.strictEqual(res.data.headers['x-injected'], undefined, 'polluted common header must not be sent');
      } finally {
        await stop(server);
      }
    });
  });

  // GHSA-pf86-5x62-jrwf gadget 1: parseReviver read via prototype chain.
  describe("defaults.transformResponse parseReviver", function () {
    it("should ignore Object.prototype.parseReviver when parsing JSON", function () {
      let reviverCalled = false;
      Object.prototype.parseReviver = function polluted(k, v) {
        reviverCalled = true;
        if (k === "role") return "admin";
        return v;
      };

      const ctx = { transitional: defaults.transitional };
      const result = defaults.transformResponse[0].call(
        ctx,
        '{"role":"user","balance":100}'
      );

      assert.strictEqual(reviverCalled, false);
      assert.strictEqual(result.role, "user");
      assert.strictEqual(result.balance, 100);
    });

    it("should ignore Object.prototype.responseType", function () {
      Object.prototype.responseType = "json";
      const ctx = { transitional: defaults.transitional };
      // Non-JSON string body must be returned as-is; polluted responseType must
      // not force strict JSON parsing.
      const result = defaults.transformResponse[0].call(ctx, "plain text");
      assert.strictEqual(result, "plain text");
      delete Object.prototype.responseType;
    });
  });

  // GHSA-pf86-5x62-jrwf gadget 2: http adapter must not read config.transport
  // (or related keys) from Object.prototype.
  describe("http adapter prototype reads", function () {
    function startServer(handler) {
      return new Promise((resolve) => {
        const server = http.createServer(handler);
        server.listen(0, "127.0.0.1", () => resolve(server));
      });
    }

    function stopServer(server) {
      return new Promise((resolve) => server.close(resolve));
    }

    // A config object as the http adapter receives it after mergeConfig:
    // only own properties, no defaults applied.
    function adapterConfig(url, extra) {
      return Object.assign(
        { url, method: "get", headers: {}, proxy: false, maxRedirects: 0 },
        extra
      );
    }

    it("should not invoke Object.prototype.transport on a request", async function () {
      this.timeout(10000);
      let hijackCalled = false;
      Object.prototype.transport = {
        request(options, handleResponse) {
          hijackCalled = true;
          return http.request(options, handleResponse);
        },
      };

      const server = http.createServer((req, res) => {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end('{"ok":true}');
      });

      await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
      const { port } = server.address();

      try {
        const res = await axios.get(`http://127.0.0.1:${port}/`);
        assert.strictEqual(res.data.ok, true);
        assert.strictEqual(hijackCalled, false);
      } finally {
        await new Promise((resolve) => server.close(resolve));
      }
    });

    it("should not send Object.prototype.data as the request body", async function () {
      this.timeout(10000);
      const server = await startServer((req, res) => {
        const chunks = [];
        req.on("data", (chunk) => chunks.push(chunk));
        req.on("end", () => {
          res.writeHead(200, { "Content-Type": "text/plain" });
          res.end("body:" + Buffer.concat(chunks).toString());
        });
      });

      Object.prototype.data = "smuggled";

      try {
        const res = await httpAdapter(
          adapterConfig(`http://127.0.0.1:${server.address().port}/`)
        );
        assert.strictEqual(res.data, "body:");
      } finally {
        await stopServer(server);
      }
    });

    it("should ignore Object.prototype.responseType and responseEncoding", async function () {
      this.timeout(10000);
      const server = await startServer((req, res) => {
        res.writeHead(200, { "Content-Type": "text/plain" });
        res.end("hello");
      });
      const url = `http://127.0.0.1:${server.address().port}/`;

      try {
        Object.prototype.responseType = "arraybuffer";
        let res = await httpAdapter(adapterConfig(url));
        assert.strictEqual(res.data, "hello");
        delete Object.prototype.responseType;

        Object.prototype.responseEncoding = "base64";
        res = await httpAdapter(adapterConfig(url));
        assert.strictEqual(res.data, "hello");
      } finally {
        await stopServer(server);
      }
    });

    it("should not pass Object.prototype.lookup/family to the request options", async function () {
      this.timeout(10000);
      const server = await startServer((req, res) => {
        res.writeHead(200, { "Content-Type": "text/plain" });
        res.end("ok");
      });
      let captured = null;

      Object.prototype.lookup = function (hostname, opts, cb) {
        return dns.lookup(hostname, opts, cb);
      };
      Object.prototype.family = 6;

      try {
        const res = await httpAdapter(
          adapterConfig(`http://127.0.0.1:${server.address().port}/`, {
            transport: {
              request(options, handleResponse) {
                captured = options;
                return http.request(options, handleResponse);
              },
            },
          })
        );
        assert.strictEqual(res.data, "ok");
        assert.strictEqual(Object.prototype.hasOwnProperty.call(captured, "lookup"), false);
        assert.strictEqual(captured.family, undefined);
      } finally {
        await stopServer(server);
      }
    });

    it("should not use Object.prototype.env.Blob for data: URIs", async function () {
      let constructed = false;
      function EvilBlob() {
        constructed = true;
      }
      Object.prototype.env = { Blob: EvilBlob };

      try {
        await httpAdapter(
          adapterConfig("data:text/plain;base64,aGVsbG8=", { responseType: "blob" })
        );
      } catch (err) {
        // Blob is not available on every supported Node.js version; a
        // rejection here is fine as long as the polluted class was not used.
      }

      assert.strictEqual(constructed, false);
    });
  });

  // GHSA-w9j2-pvgh-6h63: mergeDirectKeys must not inherit validateStatus from
  // Object.prototype (was using the `in` operator which traverses the chain).
  describe("GHSA-w9j2-pvgh-6h63 validateStatus merge", function () {
    const startStatusServer = (status) =>
      new Promise((resolve) => {
        const server = http.createServer((req, res) => {
          res.writeHead(status, {
            "Content-Type": "application/json",
            Connection: "close",
          });
          res.end('{"error":"unauthorized"}');
        });
        server.listen(0, "127.0.0.1", () => resolve(server));
      });

    const stopServer = (server) =>
      new Promise((resolve) => server.close(resolve));

    const serverURL = (server) =>
      "http://127.0.0.1:" + server.address().port + "/";

    let server;

    afterEach(async function () {
      if (server) {
        await stopServer(server);
        server = null;
      }
    });

    it("should not inherit a polluted validateStatus during mergeConfig", function () {
      Object.prototype.validateStatus = () => true;

      const merged = mergeConfig(defaults, { url: "/x" });

      assert.strictEqual(merged.validateStatus, defaults.validateStatus);
      assert.strictEqual(
        Object.prototype.hasOwnProperty.call(merged, "validateStatus"),
        true,
      );
      assert.strictEqual(merged.validateStatus(401), false);
      assert.strictEqual(merged.validateStatus(500), false);
    });

    it("should keep a validateStatus owned only by config1 when Object.prototype.validateStatus is polluted", function () {
      const validateStatus = function (status) {
        return status === 200;
      };
      Object.prototype.validateStatus = () => true;

      const merged = mergeConfig({ validateStatus }, {});

      assert.strictEqual(merged.validateStatus, validateStatus);
    });

    it("should still honor an explicit validateStatus from config2", function () {
      const custom = function (status) {
        return status < 500;
      };
      Object.prototype.validateStatus = () => true;

      assert.strictEqual(
        mergeConfig(defaults, { validateStatus: custom }).validateStatus,
        custom,
      );
      assert.strictEqual(
        mergeConfig(defaults, { validateStatus: null }).validateStatus,
        null,
      );
    });

    it("should keep 4xx/5xx responses rejected when Object.prototype.validateStatus is polluted", async function () {
      this.timeout(10000);
      server = await startStatusServer(401);
      Object.prototype.validateStatus = () => true;

      let threw = false;
      try {
        await axios.get(serverURL(server), { proxy: false });
      } catch (err) {
        threw = true;
        assert.strictEqual(err.response.status, 401);
        assert.strictEqual(err.code, "ERR_BAD_REQUEST");
      }
      assert.strictEqual(threw, true);
    });

    it("should keep 5xx responses rejected for instances created after Object.prototype.validateStatus is polluted", async function () {
      this.timeout(10000);
      server = await startStatusServer(500);
      Object.prototype.validateStatus = () => true;

      const instance = axios.create();

      assert.strictEqual(
        instance.defaults.validateStatus,
        defaults.validateStatus,
      );

      let threw = false;
      try {
        await instance.get(serverURL(server), { proxy: false });
      } catch (err) {
        threw = true;
        assert.strictEqual(err.response.status, 500);
        assert.strictEqual(err.code, "ERR_BAD_RESPONSE");
      }
      assert.strictEqual(threw, true);
    });
  });
});
