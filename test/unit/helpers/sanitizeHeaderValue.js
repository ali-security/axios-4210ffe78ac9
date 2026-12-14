import assert from 'assert';
import AxiosHeaders from '../../../lib/core/AxiosHeaders.js';
import {
  sanitizeHeaderValue,
  sanitizeByteStringHeaderValue,
  toByteStringHeaderObject
} from '../../../lib/helpers/sanitizeHeaderValue.js';

describe('helpers::sanitizeHeaderValue', function () {
  it('should remove CR/LF and other control characters', function () {
    assert.strictEqual(sanitizeHeaderValue('ok\r\nInjected: yes'), 'okInjected: yes');
    assert.strictEqual(sanitizeHeaderValue('ok\u0000\u0001\u001f\u007fbad'), 'okbad');
    assert.strictEqual(sanitizeHeaderValue('ok\tvalue'), 'ok\tvalue');
  });

  it('should remove boundary whitespace', function () {
    assert.strictEqual(sanitizeHeaderValue(' \tvalue\t '), 'value');
  });

  it('should preserve non-control Unicode characters', function () {
    assert.strictEqual(sanitizeHeaderValue('请求用户'), '请求用户');
  });

  it('should sanitize array values recursively', function () {
    assert.deepStrictEqual(
      sanitizeHeaderValue([' safe=1 ', 'unsafe=1\nInjected: true']),
      ['safe=1', 'unsafe=1Injected: true']
    );
  });
});

describe('helpers::sanitizeByteStringHeaderValue', function () {
  it('should remove characters outside of the byte string range', function () {
    assert.strictEqual(sanitizeByteStringHeaderValue('请求用户'), '');
    assert.strictEqual(sanitizeByteStringHeaderValue('naïve value'), 'naïvevalue');
  });

  it('should remove CR/LF and other control characters', function () {
    assert.strictEqual(sanitizeByteStringHeaderValue('\tok\r\nInjected: yes '), 'okInjected: yes');
    assert.strictEqual(sanitizeByteStringHeaderValue('ok\u0000\u007fbad'), 'okbad');
  });
});

describe('helpers::toByteStringHeaderObject', function () {
  it('should sanitize every header value', function () {
    const headers = new AxiosHeaders({
      'x-safe': 'value',
      'x-unicode': '请求用户'
    });

    // bypass AxiosHeaders#set to emulate a value assigned directly to the instance
    headers['x-injected'] = 'ok\r\nInjected: yes';
    headers['set-cookie'] = ['a=1', 'b=2\r\nInjected: yes'];

    const result = toByteStringHeaderObject(headers);

    assert.strictEqual(result['x-safe'], 'value');
    assert.strictEqual(result['x-unicode'], '');
    assert.strictEqual(result['x-injected'], 'okInjected: yes');
    assert.deepStrictEqual(result['set-cookie'], ['a=1', 'b=2Injected: yes']);
    assert.strictEqual(result.Injected, undefined);
  });
});
