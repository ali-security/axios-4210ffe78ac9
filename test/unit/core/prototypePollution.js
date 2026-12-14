"use strict";

import assert from "assert";
import utils from "../../../lib/utils.js";
import mergeConfig from "../../../lib/core/mergeConfig.js";
import defaults from "../../../lib/defaults/index.js";
import AxiosHeaders from "../../../lib/core/AxiosHeaders.js";

describe("Prototype Pollution Protection", function () {
  afterEach(function () {
    // Clean up any pollution that might have occurred
    delete Object.prototype.polluted;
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
});
