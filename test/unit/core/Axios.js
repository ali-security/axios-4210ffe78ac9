import axios from "../../../index.js";
import Axios from "../../../lib/core/Axios.js";
import methodList from "../../../lib/core/methodList.js";
import defaults from "../../../lib/defaults/index.js";
import assert from "assert";

const expectedMethodList = [
  'get',
  'delete',
  'head',
  'options',
  'post',
  'put',
  'patch',
  'purge',
  'link',
  'unlink',
  'query',
];

describe('Axios', function () {
  describe("handle un-writable error stack", function () {
    async function testUnwritableErrorStack(stackAttributes) {
      const axios = new Axios({});
      // mock axios._request to return an Error with an un-writable stack property
      axios._request = () => {
        const mockError = new Error("test-error");
        Object.defineProperty(mockError, "stack", stackAttributes);
        throw mockError;
      }
      try {
        await axios.request("test-url", {})
      } catch (e) {
        assert.strictEqual(e.message, "test-error")
      }
    }

    it('should support errors with a defined but un-writable stack', async function () {
      await testUnwritableErrorStack({value: {}, writable: false})
    });

    it('should support errors with an undefined and un-writable stack', async function () {
      await testUnwritableErrorStack({value: undefined, writable: false})
    });

    it('should support errors with a custom getter/setter for the stack property', async function () {
      await testUnwritableErrorStack({
        get: () => ({}),
        set: () => {
          throw new Error('read-only');
        }
      })
    });

    it('should support errors with a custom getter/setter for the stack property (null case)', async function () {
      await testUnwritableErrorStack({
        get: () => null,
        set: () => {
          throw new Error('read-only');
        }
      })
    });
  });

  it('should not throw if the config argument is omitted', () => {
    const client = new Axios();

    assert.deepStrictEqual(client.defaults, {});
  });

  it('should define default headers for every supported method', () => {
    assert.deepStrictEqual(methodList, expectedMethodList);
    assert.strictEqual(Object.isFrozen(methodList), true);

    expectedMethodList.forEach((method) => {
      assert.deepStrictEqual(defaults.headers[method], {});
    });
  });

  it('should apply only the matching method header defaults', async function () {
    const client = axios.create();

    expectedMethodList.forEach((method) => {
      client.defaults.headers[method][`X-Method-${method}`] = method;
    });

    for (const requestMethod of expectedMethodList) {
      await client.request({
        method: requestMethod,
        url: '/method-headers',
        adapter: async (config) => {
          assert.strictEqual(config.headers.get(`X-Method-${requestMethod}`), requestMethod);

          expectedMethodList.forEach((method) => {
            assert.strictEqual(config.headers.has(method), false);

            if (method !== requestMethod) {
              assert.strictEqual(config.headers.has(`X-Method-${method}`), false);
            }
          });

          return {
            data: null,
            status: 200,
            statusText: 'OK',
            headers: {},
            config,
            request: {}
          };
        }
      });
    }
  });

  describe('method header buckets and prototype pollution', function () {
    function captureRequestHeaders(client, requestConfig) {
      let captured;

      return client.request(Object.assign({
        url: '/method-headers',
        adapter: async (config) => {
          captured = config.headers;

          return {
            data: null,
            status: 200,
            statusText: 'OK',
            headers: {},
            config,
            request: {}
          };
        }
      }, requestConfig)).then(() => captured);
    }

    ['options', 'purge', 'link', 'unlink', 'query'].forEach((method) => {
      it(`should not inject headers from a polluted Object.prototype.${method} into ${method.toUpperCase()} requests`, async function () {
        try {
          Object.prototype[method] = {'X-Injected': 'evil'};

          const headers = await captureRequestHeaders(axios, {method});

          assert.strictEqual(headers.has('X-Injected'), false, 'polluted method headers must not be sent');
          assert.strictEqual(headers.has(method), false);
        } finally {
          delete Object.prototype[method];
        }
      });
    });

    it('should not inject headers from a polluted Object.prototype bucket for a custom request method', async function () {
      try {
        Object.prototype.propfind = {'X-Injected': 'evil'};

        const headers = await captureRequestHeaders(axios, {method: 'PROPFIND'});

        assert.strictEqual(headers.has('X-Injected'), false, 'polluted method headers must not be sent');
      } finally {
        delete Object.prototype.propfind;
      }
    });

    it('should not inject headers from a polluted Object.prototype into an instance without method header defaults', async function () {
      const client = new Axios({headers: {common: {'X-Common': 'yes'}}});

      try {
        Object.prototype.options = {'X-Injected': 'evil'};

        const headers = await captureRequestHeaders(client, {method: 'options'});

        assert.strictEqual(headers.get('X-Common'), 'yes');
        assert.strictEqual(headers.has('X-Injected'), false, 'polluted method headers must not be sent');
      } finally {
        delete Object.prototype.options;
      }
    });

    it('should not send per-instance OPTIONS header defaults as a literal "options" header', async function () {
      const client = axios.create();

      client.defaults.headers.options['X-Options-Only'] = 'yes';

      const optionsHeaders = await captureRequestHeaders(client, {method: 'options'});

      assert.strictEqual(optionsHeaders.get('X-Options-Only'), 'yes');
      assert.strictEqual(optionsHeaders.has('options'), false);

      const getHeaders = await captureRequestHeaders(client, {method: 'get'});

      assert.strictEqual(getHeaders.has('X-Options-Only'), false);
      assert.strictEqual(getHeaders.has('options'), false);
    });
  });
});
