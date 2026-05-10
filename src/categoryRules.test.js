import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { inferKnownExpenseCategory } from "./categoryRules.js";

describe("inferKnownExpenseCategory", () => {
  [
    ["배민클럽", "구독서비스", "배달멤버십"],
    ["부산도시가스 (평균)", "주거·공과금", "전기·가스·수도"],
    ["전기료 (평균)", "주거·공과금", "전기·가스·수도"],
    ["롯데카드 연회비", "금융·보험·세금", "수수료·이자"],
    ["커피", "식비", "카페·간식"],
    ["택시", "교통·이동", "택시·대리"],
    ["쿠팡: 버섯, 우유, 계란, 파스타면, 파스타소스, 도마, 메디폼", "쇼핑·생활용품", "생필품"],
  ].forEach(([memo, mainCategory, subCategory]) => {
    it(memo, () => {
      assert.deepEqual(
        (({ keywords, ...rule }) => rule)(inferKnownExpenseCategory("", memo)),
        { mainCategory, subCategory },
      );
    });
  });
});
