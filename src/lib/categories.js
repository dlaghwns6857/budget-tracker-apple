import { inferKnownExpenseCategory } from '../categoryRules.js'
import { TOTAL_KEY as BUDGET_TOTAL_KEY } from './budget.js'

export const EXPENSE_CATEGORY_TREE = {
  '주거·공과금': ['월세·대출이자', '관리비', '전기·가스·수도', '생활설비'],
  '식비': ['집밥·식재료', '외식', '배달', '카페·간식', '술·유흥성 식비'],
  '교통·이동': ['대중교통', '택시·대리', '차량유지', '주유·충전', '주차·하이패스'],
  '통신·디지털': ['휴대폰요금', '인터넷·TV', '기기·수리', '클라우드·앱결제'],
  '구독서비스': ['AI 구독', '영상 구독', '음악·오디오', '쇼핑멤버십', '배달멤버십', '뉴스·학습구독', '기타 구독'],
  '쇼핑·생활용품': ['생필품', '의류·잡화', '뷰티·미용', '전자제품·소형가전', '선물·기념품', '반려동물'],
  '건강·의료': ['병원·약국', '운동·헬스', '영양제·건강식품', '심리·상담'],
  '여가·관계': ['문화생활', '여행·숙박', '취미', '모임·경조사', '데이트'],
  '금융·보험·세금': ['보험료', '세금·공과', '수수료·이자', '벌금·과태료'],
  '자기계발·투자성 지출': ['교육·강의', '도서·자료', '업무도구', '자격증·시험', '커리어투자'],
  '자산이동·충전': ['카드값 납부', '계좌이체', '간편결제 충전', '지역화폐 충전', '현금인출', '투자금 이동'],
  '일회성·예비비': ['가전·가구 대형구매', '이사·수리', '가족지원', '분실·사고', '기타 예외지출'],
}

export const EXPENSE_MAIN_CATEGORIES = Object.keys(EXPENSE_CATEGORY_TREE)
export const DEFAULT_EXPENSE_MAIN = '식비'
export const DEFAULT_EXPENSE_CATEGORIES = EXPENSE_MAIN_CATEGORIES.flatMap(
  (main) => EXPENSE_CATEGORY_TREE[main],
)
export const DEFAULT_INCOME_CATEGORIES = [
  '월급', '부수입', '용돈', '상여금', '금융소득', '중고거래', '기타수입',
]

// Spending that only moves money between accounts is not consumption. Summaries
// exclude it; the calendar must use the same predicate or the two disagree.
export const TRANSFER_MAIN_CATEGORY = '자산이동·충전'

export const CATEGORY_COLORS = {
  '주거·공과금': '#45B7D1', '식비': '#FF6B6B', '교통·이동': '#4ECDC4', '통신·디지털': '#96CEB4',
  '구독서비스': '#DDA0DD', '쇼핑·생활용품': '#F7DC6F', '건강·의료': '#98D8C8', '여가·관계': '#BB8FCE',
  '금융·보험·세금': '#82E0AA', '자기계발·투자성 지출': '#85C1E9', '자산이동·충전': '#A3AAB8', '일회성·예비비': '#7F8CFF',
  '월세·대출이자': '#45B7D1', '관리비': '#7EB7D6', '전기·가스·수도': '#8AC6D1', '생활설비': '#9AD0E6',
  '집밥·식재료': '#FF8A8A', '외식': '#FF6B6B', '배달': '#FF7A59', '카페·간식': '#E59866', '술·유흥성 식비': '#C96A6A',
  '대중교통': '#4ECDC4', '택시·대리': '#53A8E8', '차량유지': '#6FB7B2', '주유·충전': '#F6A04D', '주차·하이패스': '#72B7D2',
  '휴대폰요금': '#96CEB4', '인터넷·TV': '#86BFA9', '기기·수리': '#A7C7E7', '클라우드·앱결제': '#91A7FF',
  'AI 구독': '#B47AFF', '영상 구독': '#DDA0DD', '음악·오디오': '#C084FC', '쇼핑멤버십': '#F7B267', '배달멤버십': '#FF8C42', '뉴스·학습구독': '#85C1E9', '기타 구독': '#B5A7D6',
  '생필품': '#FFB347', '의류·잡화': '#F7DC6F', '뷰티·미용': '#F5A6C8', '전자제품·소형가전': '#8EA7E9', '선물·기념품': '#F1948A', '반려동물': '#D2B48C',
  '병원·약국': '#98D8C8', '운동·헬스': '#82E0AA', '영양제·건강식품': '#9BDAB0', '심리·상담': '#A3C8E8',
  '문화생활': '#BB8FCE', '여행·숙박': '#6C9CFF', '취미': '#BFA8E0', '모임·경조사': '#F1948A', '데이트': '#FF8BA5',
  '보험료': '#82E0AA', '세금·공과': '#96D4AE', '수수료·이자': '#D4B088', '벌금·과태료': '#F24565',
  '교육·강의': '#85C1E9', '도서·자료': '#A3C0E0', '업무도구': '#6C9CFF', '자격증·시험': '#5E60CE', '커리어투자': '#2A9D8F',
  '카드값 납부': '#A3AAB8', '계좌이체': '#B8C0CC', '간편결제 충전': '#A7B4C4', '지역화폐 충전': '#9DA7B6', '현금인출': '#B0B8C4', '투자금 이동': '#7F8C8D',
  '가전·가구 대형구매': '#7F8CFF', '이사·수리': '#8EA7E9', '가족지원': '#E59866', '분실·사고': '#F1948A', '기타 예외지출': '#B5B5E0',
  '월급': '#2ECC71', '부수입': '#27AE60', '용돈': '#1ABC9C',
  '상여금': '#F39C12', '금융소득': '#3498DB', '중고거래': '#9B59B6', '기타수입': '#FF8C42',
}

export const CATEGORY_COLOR_PALETTE = [
  '#FF6B6B', '#4ECDC4', '#45B7D1', '#F7B267', '#7F8CFF', '#2ECC71',
  '#B47AFF', '#FF8C42', '#FF5D8F', '#00C2A8', '#FFD166', '#5E60CE',
  '#2A9D8F', '#E76F51', '#6C9CFF', '#F28482', '#84A59D', '#F6BD60',
]

export const PASTEL_CATEGORIES = {
  ...CATEGORY_COLORS,
  '월급': '#96D4AE',
  '부수입': '#9BDAB0',
  '용돈': '#8FD9D0',
  '상여금': '#FFC996',
  '금융소득': '#A3C8E8',
  '중고거래': '#C9A3E0',
  '기타수입': '#FFBE8A',
}

export const getCategoryColor = (name, colors = {}) => {
  if (colors[name]) return colors[name]
  if (PASTEL_CATEGORIES[name]) return PASTEL_CATEGORIES[name]
  if (CATEGORY_COLORS[name]) return CATEGORY_COLORS[name]
  const hash = Array.from(String(name || '')).reduce((sum, char) => sum + char.charCodeAt(0), 0)
  return CATEGORY_COLOR_PALETTE[hash % CATEGORY_COLOR_PALETTE.length]
}

export const buildCategoryColorMap = (categoryNames, existingColors = {}) => {
  const nextColors = { ...existingColors }
  categoryNames.forEach((name) => {
    if (!nextColors[name]) nextColors[name] = getCategoryColor(name, nextColors)
  })
  return nextColors
}

export const getExpenseSubCategories = (mainCategory) =>
  EXPENSE_CATEGORY_TREE[mainCategory] || EXPENSE_CATEGORY_TREE[DEFAULT_EXPENSE_MAIN]

export const findMainBySubCategory = (subCategory) =>
  EXPENSE_MAIN_CATEGORIES.find((main) => EXPENSE_CATEGORY_TREE[main].includes(subCategory))

const textHas = (text, keywords) => keywords.some((keyword) => text.includes(keyword))

export const inferExpenseCategory = (category = '', memo = '') => {
  const current = String(category || '').trim()
  const text = `${current} ${memo || ''}`.toLowerCase()
  const known = inferKnownExpenseCategory(current, memo)
  // An exact sub-category name is a decision the user already made, so it wins
  // over keyword guessing. Checking the keyword rules first meant
  // "월세·대출이자" matched the "이자" fee keyword and was filed under
  // 금융·보험·세금 — a rent payment landing in bank charges.
  const exactMain = findMainBySubCategory(current)
  if (exactMain) return { mainCategory: exactMain, subCategory: current }
  if (known) return { mainCategory: known.mainCategory, subCategory: known.subCategory }

  if (textHas(text, ['카드값', '카드대금', '카드 납부', '선결제', '리볼빙'])) return { mainCategory: '자산이동·충전', subCategory: '카드값 납부' }
  if (textHas(text, ['계좌이체', '이체', '생활비통장', '비상금'])) return { mainCategory: '자산이동·충전', subCategory: '계좌이체' }
  if (textHas(text, ['카카오페이 충전', '네이버페이 충전', '토스머니', '페이 충전'])) return { mainCategory: '자산이동·충전', subCategory: '간편결제 충전' }
  if (textHas(text, ['동백전', '지역화폐', '제로페이', '상품권 충전'])) return { mainCategory: '자산이동·충전', subCategory: '지역화폐 충전' }
  if (textHas(text, ['atm', '현금인출', '출금'])) return { mainCategory: '자산이동·충전', subCategory: '현금인출' }
  if (textHas(text, ['증권', '주식', '코인', 'isa', '투자금'])) return { mainCategory: '자산이동·충전', subCategory: '투자금 이동' }

  if (textHas(text, ['월세', '전세', '대출이자'])) return { mainCategory: '주거·공과금', subCategory: '월세·대출이자' }
  if (textHas(text, ['관리비', '주거/관리비'])) return { mainCategory: '주거·공과금', subCategory: '관리비' }
  if (textHas(text, ['전기', '가스', '수도'])) return { mainCategory: '주거·공과금', subCategory: '전기·가스·수도' }
  if (textHas(text, ['도어락', '수리', '설비', '전구'])) return { mainCategory: '주거·공과금', subCategory: '생활설비' }

  if (textHas(text, ['배민', '배달', '요기요', '쿠팡이츠'])) return { mainCategory: '식비', subCategory: '배달' }
  if (textHas(text, ['카페', '커피', '스타벅스', '메가커피', '간식', '빵', '디저트'])) return { mainCategory: '식비', subCategory: '카페·간식' }
  if (textHas(text, ['술', '포차', '맥주', '와인', '소주', '유흥'])) return { mainCategory: '식비', subCategory: '술·유흥성 식비' }
  if (textHas(text, ['마트', '식재료', '장보기', '반찬', '정육', '채소'])) return { mainCategory: '식비', subCategory: '집밥·식재료' }
  if (textHas(text, ['식비', '외식', '식당', '점심', '저녁', '음식'])) return { mainCategory: '식비', subCategory: '외식' }

  if (textHas(text, ['택시', '대리', '타다'])) return { mainCategory: '교통·이동', subCategory: '택시·대리' }
  if (textHas(text, ['주유', '충전소', 'lpg'])) return { mainCategory: '교통·이동', subCategory: '주유·충전' }
  if (textHas(text, ['주차', '하이패스', '통행료'])) return { mainCategory: '교통·이동', subCategory: '주차·하이패스' }
  if (textHas(text, ['세차', '정비', '타이어', '차량'])) return { mainCategory: '교통·이동', subCategory: '차량유지' }
  if (textHas(text, ['교통', '버스', '지하철', '교통카드'])) return { mainCategory: '교통·이동', subCategory: '대중교통' }

  if (textHas(text, ['휴대폰', 'skt', 'kt', 'lgu', '통신'])) return { mainCategory: '통신·디지털', subCategory: '휴대폰요금' }
  if (textHas(text, ['인터넷', 'iptv', 'tv'])) return { mainCategory: '통신·디지털', subCategory: '인터넷·TV' }
  if (textHas(text, ['icloud', 'google one', '앱스토어', '플레이스토어', '클라우드'])) return { mainCategory: '통신·디지털', subCategory: '클라우드·앱결제' }
  if (textHas(text, ['충전기', '케이블', '기기', '수리'])) return { mainCategory: '통신·디지털', subCategory: '기기·수리' }

  if (textHas(text, ['chatgpt', 'claude', 'perplexity', 'openai', 'ai'])) return { mainCategory: '구독서비스', subCategory: 'AI 구독' }
  if (textHas(text, ['넷플릭스', 'netflix', '유튜브', 'youtube', '티빙', '웨이브', '디즈니'])) return { mainCategory: '구독서비스', subCategory: '영상 구독' }
  if (textHas(text, ['멜론', 'spotify', '스포티파이', '음악', '오디오', '윌라'])) return { mainCategory: '구독서비스', subCategory: '음악·오디오' }
  if (textHas(text, ['쿠팡와우', '와우', '네이버플러스', '컬리멤버스'])) return { mainCategory: '구독서비스', subCategory: '쇼핑멤버십' }
  if (textHas(text, ['배민클럽', '요기패스', '배달멤버십'])) return { mainCategory: '구독서비스', subCategory: '배달멤버십' }
  if (textHas(text, ['클래스101', '리디셀렉트', '뉴스', '신문', '학습구독'])) return { mainCategory: '구독서비스', subCategory: '뉴스·학습구독' }
  if (textHas(text, ['구독', '멤버십', '서비스'])) return { mainCategory: '구독서비스', subCategory: '기타 구독' }

  if (textHas(text, ['화장품', '미용', '네일', '헤어', '뷰티'])) return { mainCategory: '쇼핑·생활용품', subCategory: '뷰티·미용' }
  if (textHas(text, ['옷', '의류', '신발', '가방', '잡화'])) return { mainCategory: '쇼핑·생활용품', subCategory: '의류·잡화' }
  if (textHas(text, ['전자', '가전', '키보드', '이어폰'])) return { mainCategory: '쇼핑·생활용품', subCategory: '전자제품·소형가전' }
  if (textHas(text, ['선물', '꽃', '기념품'])) return { mainCategory: '쇼핑·생활용품', subCategory: '선물·기념품' }
  if (textHas(text, ['반려', '동물', '강아지', '고양이', '펫'])) return { mainCategory: '쇼핑·생활용품', subCategory: '반려동물' }
  if (textHas(text, ['생활용품', '생필품', '휴지', '세제', '샴푸', '쿠팡', '쇼핑', '편의점', 'gs25', 'cu ', '세븐일레븐', '다이소', '올리브영', '이마트', '홈플러스'])) return { mainCategory: '쇼핑·생활용품', subCategory: '생필품' }

  if (textHas(text, ['병원', '약국', '의료', '치과'])) return { mainCategory: '건강·의료', subCategory: '병원·약국' }
  if (textHas(text, ['헬스', '운동', 'pt', '필라테스'])) return { mainCategory: '건강·의료', subCategory: '운동·헬스' }
  if (textHas(text, ['영양제', '비타민', '유산균', '단백질'])) return { mainCategory: '건강·의료', subCategory: '영양제·건강식품' }

  if (textHas(text, ['여행', '숙박', '호텔', '항공', '렌터카'])) return { mainCategory: '여가·관계', subCategory: '여행·숙박' }
  if (textHas(text, ['영화', '공연', '전시', '문화'])) return { mainCategory: '여가·관계', subCategory: '문화생활' }
  if (textHas(text, ['게임', '취미', '악기'])) return { mainCategory: '여가·관계', subCategory: '취미' }
  if (textHas(text, ['경조사', '축의', '조의', '모임', '회비'])) return { mainCategory: '여가·관계', subCategory: '모임·경조사' }
  if (textHas(text, ['데이트', '기념일'])) return { mainCategory: '여가·관계', subCategory: '데이트' }

  if (textHas(text, ['보험'])) return { mainCategory: '금융·보험·세금', subCategory: '보험료' }
  if (textHas(text, ['세금', '주민세', '자동차세'])) return { mainCategory: '금융·보험·세금', subCategory: '세금·공과' }
  if (textHas(text, ['수수료', '이자', '연체'])) return { mainCategory: '금융·보험·세금', subCategory: '수수료·이자' }
  if (textHas(text, ['벌금', '과태료', '범칙금'])) return { mainCategory: '금융·보험·세금', subCategory: '벌금·과태료' }

  if (textHas(text, ['강의', '학원', '교육'])) return { mainCategory: '자기계발·투자성 지출', subCategory: '교육·강의' }
  if (textHas(text, ['책', '도서', '전자책', '자료'])) return { mainCategory: '자기계발·투자성 지출', subCategory: '도서·자료' }
  if (textHas(text, ['업무', '툴', '노션', '개발', '템플릿'])) return { mainCategory: '자기계발·투자성 지출', subCategory: '업무도구' }
  if (textHas(text, ['자격증', '시험', '토익', '접수비'])) return { mainCategory: '자기계발·투자성 지출', subCategory: '자격증·시험' }

  if (textHas(text, ['가구', '냉장고', '침대', '책상'])) return { mainCategory: '일회성·예비비', subCategory: '가전·가구 대형구매' }
  if (textHas(text, ['이사', '도배', '수리'])) return { mainCategory: '일회성·예비비', subCategory: '이사·수리' }
  if (textHas(text, ['가족', '부모님', '지원'])) return { mainCategory: '일회성·예비비', subCategory: '가족지원' }
  if (textHas(text, ['분실', '사고'])) return { mainCategory: '일회성·예비비', subCategory: '분실·사고' }

  return { mainCategory: '일회성·예비비', subCategory: '기타 예외지출' }
}

export const normalizeRecordCategory = (item) => {
  if (item.type === 'income') {
    const subCategory = item.subCategory || item.category || DEFAULT_INCOME_CATEGORIES[0]
    return { ...item, mainCategory: '수입', subCategory, category: subCategory }
  }
  const inferred = inferExpenseCategory(item.subCategory || item.category, item.memo)
  return { ...item, ...inferred, category: inferred.subCategory }
}

export const normalizeBudgetMap = (buds = {}) =>
  Object.fromEntries(
    Object.entries(buds || {}).map(([ym, monthBudget]) => {
      const next = {}
      Object.entries(monthBudget || {}).forEach(([cat, amount]) => {
        // The monthly total is a reserved row, not a category; running it
        // through the classifier would fold it into 기타 예외지출.
        if (cat === BUDGET_TOTAL_KEY) {
          next[cat] = amount
          return
        }
        const { subCategory } = inferExpenseCategory(cat)
        next[subCategory] = (next[subCategory] || 0) + amount
      })
      return [ym, next]
    }),
  )

/**
 * True for spending that actually leaves the household budget. Transfers
 * between the user's own accounts are excluded.
 */
export const isActualExpense = (tx) =>
  tx.type === 'expense' &&
  (tx.mainCategory || findMainBySubCategory(tx.category)) !== TRANSFER_MAIN_CATEGORY

/**
 * Has this charge actually happened yet?
 *
 * The month's recurring charges are all materialised the first time the app
 * opens that month, so on the 1st the rent due on the 25th already exists as a
 * row. Counting it as spent makes the month look 620,000 poorer than it is for
 * three weeks. A charge counts once its date arrives; until then it is
 * committed money reported separately.
 */
export const hasOccurred = (tx, todayStr) => tx.date <= todayStr

/** Spending already gone from the account. */
export const isSpent = (tx, todayStr) => isActualExpense(tx) && hasOccurred(tx, todayStr)

/** Committed but not yet charged — what the user still has to pay this month. */
export const isPending = (tx, todayStr) => isActualExpense(tx) && !hasOccurred(tx, todayStr)
