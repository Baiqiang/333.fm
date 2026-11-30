// Exact DR-UD statistics: optimal solve length (DR moves), HTR coset distance and NISS HTR length
// for every one of the 19,508,428,800 DR states, aggregated per HTR coset.
// Output lines: coset|HTR distance|scramble reaching the coset|solution:niss:count ...
// Usage: see scripts/htr-trigger-data.ts.
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <omp.h>

#define NC 40320
#define NE 40320
#define NMOVES 10
#define TOTAL ((uint64_t)NC * NE * 12)
#define MAXD 20
#define MAXN 16

static const char *MOVE_NAMES[NMOVES] = {"U", "U'", "U2", "D", "D'", "D2", "R2", "L2", "F2", "B2"};
static const int MOVE_AXIS[NMOVES] = {1, 1, 1, 1, 1, 1, 0, 0, 2, 2};
static const int MOVE_SIGN[NMOVES] = {1, 1, 1, -1, -1, -1, 1, -1, 1, -1};
static const int MOVE_TURNS[NMOVES] = {1, 3, 2, 1, 3, 2, 2, 2, 2, 2};

typedef struct { int v[3]; } V3;
static V3 cornerPos[8], edgePos[8], slicePos[4];
// src[m][pos]: position whose piece moves into pos
static int cSrc[NMOVES][8], eSrc[NMOVES][8], sSrc[NMOVES][4];

static V3 rot(V3 p, int axis, int sign) {
  int x = p.v[0], y = p.v[1], z = p.v[2];
  V3 r;
  if (axis == 0) { if (sign > 0) { r.v[0] = x; r.v[1] = z; r.v[2] = -y; } else { r.v[0] = x; r.v[1] = -z; r.v[2] = y; } }
  else if (axis == 1) { if (sign > 0) { r.v[0] = -z; r.v[1] = y; r.v[2] = x; } else { r.v[0] = z; r.v[1] = y; r.v[2] = -x; } }
  else { if (sign > 0) { r.v[0] = y; r.v[1] = -x; r.v[2] = z; } else { r.v[0] = -y; r.v[1] = x; r.v[2] = z; } }
  return r;
}
static int eq(V3 a, V3 b) { return a.v[0] == b.v[0] && a.v[1] == b.v[1] && a.v[2] == b.v[2]; }
static int find(V3 *list, int n, V3 p) { for (int i = 0; i < n; i++) if (eq(list[i], p)) return i; return -1; }

static void buildMoves(V3 *list, int n, int src[NMOVES][8]) {
  for (int m = 0; m < NMOVES; m++) {
    for (int i = 0; i < n; i++) src[m][i] = i;
    for (int i = 0; i < n; i++) {
      V3 p = list[i];
      if (p.v[MOVE_AXIS[m]] != MOVE_SIGN[m]) continue;
      V3 q = p;
      for (int t = 0; t < MOVE_TURNS[m]; t++) q = rot(q, MOVE_AXIS[m], MOVE_SIGN[m]);
      src[m][find(list, n, q)] = i;
    }
  }
}

static int rankN(const int *p, int n) {
  int r = 0;
  for (int i = 0; i < n; i++) {
    int s = 0;
    for (int j = i + 1; j < n; j++) if (p[j] < p[i]) s++;
    r = r * (n - i) + s;
  }
  return r;
}
static void unrankN(int r, int *p, int n) {
  int code[8];
  for (int i = n - 1; i >= 0; i--) { code[i] = r % (n - i); r /= (n - i); }
  int used[8] = {0};
  for (int i = 0; i < n; i++) {
    int c = code[i];
    for (int j = 0; j < n; j++) if (!used[j]) { if (c == 0) { p[i] = j; used[j] = 1; break; } c--; }
  }
}
static int parityN(const int *p, int n) {
  int s = 0;
  for (int i = 0; i < n; i++) for (int j = i + 1; j < n; j++) if (p[j] < p[i]) s ^= 1;
  return s;
}

static uint16_t cpR[NC][NMOVES], cpL[NC][NMOVES], epR[NE][NMOVES], epL[NE][NMOVES];
static uint8_t spR[24][NMOVES], spL[24][NMOVES];
static uint8_t cpPar[NC], epPar[NE], spPar[24], spHalf[24], spFromHalf[2][12];
static int16_t cornerCoset[NC];
static uint8_t epMaskIdx[NE];
static int cosetDist[420 * 70];

static inline uint64_t encode(int cp, int ep, int sp) { return ((uint64_t)cp * NE + ep) * 12 + spHalf[sp]; }
static inline void decode(uint64_t i, int *cp, int *ep, int *sp) {
  int h = (int)(i % 12);
  uint64_t rest = i / 12;
  *ep = (int)(rest % NE);
  *cp = (int)(rest / NE);
  *sp = spFromHalf[cpPar[*cp] ^ epPar[*ep]][h];
}

static inline int getN(const uint8_t *a, uint64_t i) { return (a[i >> 1] >> ((i & 1) * 4)) & 15; }
// Lower nibble i to v if it is currently greater; returns 1 if changed.
static inline int lowerN(uint8_t *a, uint64_t i, int v) {
  uint8_t *b = &a[i >> 1];
  int sh = (i & 1) * 4;
  uint8_t old = __atomic_load_n(b, __ATOMIC_RELAXED);
  for (;;) {
    int cur = (old >> sh) & 15;
    if (cur <= v) return 0;
    uint8_t nw = (uint8_t)((old & ~(15 << sh)) | (v << sh));
    if (__atomic_compare_exchange_n(b, &old, nw, 1, __ATOMIC_RELAXED, __ATOMIC_RELAXED)) return 1;
  }
}

int main(int argc, char **argv) {
  const char *outPath = argc > 1 ? argv[1] : "dr-exact-stats.txt";
  int nc = 0, ne = 0, ns = 0;
  for (int x = -1; x <= 1; x++) for (int y = -1; y <= 1; y++) for (int z = -1; z <= 1; z++) {
    V3 p = {{x, y, z}};
    int nz = (x != 0) + (y != 0) + (z != 0);
    if (nz == 3) cornerPos[nc++] = p;
    else if (nz == 2 && y != 0) edgePos[ne++] = p;
    else if (nz == 2) slicePos[ns++] = p;
  }
  int sSrc8[NMOVES][8];
  buildMoves(cornerPos, 8, cSrc);
  buildMoves(edgePos, 8, eSrc);
  buildMoves(slicePos, 4, sSrc8);
  for (int m = 0; m < NMOVES; m++) for (int i = 0; i < 4; i++) sSrc[m][i] = sSrc8[m][i];

  int p[8], q[8];
  for (int r = 0; r < NC; r++) {
    unrankN(r, p, 8);
    cpPar[r] = parityN(p, 8);
    for (int m = 0; m < NMOVES; m++) {
      for (int i = 0; i < 8; i++) q[i] = p[cSrc[m][i]];
      cpR[r][m] = rankN(q, 8);
      for (int i = 0; i < 8; i++) q[i] = cSrc[m][p[i]];
      cpL[r][m] = rankN(q, 8);
      for (int i = 0; i < 8; i++) q[i] = p[eSrc[m][i]];
      epR[r][m] = rankN(q, 8);
      for (int i = 0; i < 8; i++) q[i] = eSrc[m][p[i]];
      epL[r][m] = rankN(q, 8);
    }
  }
  memcpy(epPar, cpPar, sizeof(epPar));
  int cnt[2] = {0, 0};
  for (int r = 0; r < 24; r++) {
    unrankN(r, p, 4);
    spPar[r] = parityN(p, 4);
    spHalf[r] = cnt[spPar[r]];
    spFromHalf[spPar[r]][cnt[spPar[r]]++] = r;
    for (int m = 0; m < NMOVES; m++) {
      for (int i = 0; i < 4; i++) q[i] = p[sSrc[m][i]];
      spR[r][m] = rankN(q, 4);
      for (int i = 0; i < 4; i++) q[i] = sSrc[m][p[i]];
      spL[r][m] = rankN(q, 4);
    }
  }

  // HTR corner group: closure of half-turn corner permutations under composition.
  static int hGroup[200][8];
  int hn = 1;
  for (int i = 0; i < 8; i++) hGroup[0][i] = i;
  for (int k = 0; k < hn; k++) {
    static const int HALF[6] = {2, 5, 6, 7, 8, 9};
    for (int h = 0; h < 6; h++) {
      int m = HALF[h];
      int nw[8];
      for (int i = 0; i < 8; i++) nw[i] = hGroup[k][cSrc[m][i]];
      int dup = 0;
      for (int j = 0; j < hn && !dup; j++) dup = !memcmp(hGroup[j], nw, sizeof(nw));
      if (!dup) memcpy(hGroup[hn++], nw, sizeof(nw));
    }
  }
  fprintf(stderr, "HTR corner group size %d\n", hn);
  // Coset Hx: relabel pieces by h. Canonical id per orbit.
  for (int r = 0; r < NC; r++) cornerCoset[r] = -1;
  int ncos = 0;
  static int cosetRep[NC];
  for (int r = 0; r < NC; r++) {
    if (cornerCoset[r] >= 0) continue;
    unrankN(r, p, 8);
    cosetRep[ncos] = r;
    for (int k = 0; k < hn; k++) {
      for (int i = 0; i < 8; i++) q[i] = hGroup[k][p[i]];
      cornerCoset[rankN(q, 8)] = ncos;
    }
    ncos++;
  }
  fprintf(stderr, "corner cosets %d\n", ncos);
  // Edge masks: UD positions holding R/L-slice edges (home x != 0).
  int maskIdxOf[256], masks[70], nm = 0;
  for (int mk = 0; mk < 256; mk++) { maskIdxOf[mk] = -1; if (__builtin_popcount(mk) == 4) { maskIdxOf[mk] = nm; masks[nm++] = mk; } }
  for (int r = 0; r < NE; r++) {
    unrankN(r, p, 8);
    int mk = 0;
    for (int i = 0; i < 8; i++) if (edgePos[p[i]].v[0] != 0) mk |= 1 << i;
    epMaskIdx[r] = maskIdxOf[mk];
  }
  // Coset BFS (right multiplication) for HTR distance and a path to each coset.
  static int parent[420 * 70], parentMove[420 * 70], queue[420 * 70];
  for (int i = 0; i < 420 * 70; i++) cosetDist[i] = -1;
  int ident[8] = {0, 1, 2, 3, 4, 5, 6, 7};
  int start = cornerCoset[rankN(ident, 8)] * 70 + epMaskIdx[rankN(ident, 8)];
  cosetDist[start] = 0;
  int qh = 0, qt = 0;
  queue[qt++] = start;
  while (qh < qt) {
    int c = queue[qh++];
    int cc = c / 70, mi = c % 70;
    for (int m = 0; m < NMOVES; m++) {
      int ncp = cpR[cosetRep[cc]][m];
      int mk = masks[mi], nmk = 0;
      for (int i = 0; i < 8; i++) if ((mk >> eSrc[m][i]) & 1) nmk |= 1 << i;
      int nc2 = cornerCoset[ncp] * 70 + maskIdxOf[nmk];
      if (cosetDist[nc2] >= 0) continue;
      cosetDist[nc2] = cosetDist[c] + 1;
      parent[nc2] = c;
      parentMove[nc2] = m;
      queue[qt++] = nc2;
    }
  }
  fprintf(stderr, "cosets reached %d\n", qt);

  uint8_t *d1 = malloc(TOTAL / 2);
  uint8_t *d2 = malloc(TOTAL / 2);
  if (!d1 || !d2) { fprintf(stderr, "alloc failed\n"); return 1; }
  memset(d1, 0xFF, TOTAL / 2);
  const uint64_t CHUNK = 1 << 22;

  // Solution BFS.
  lowerN(d1, encode(rankN(ident, 8), rankN(ident, 8), 0), 0);
  // Depths are stored mod 15 (15 = unvisited); re-expanding stale shallow states only reaches visited ones.
  for (int d = 0; d < MAXD - 1; d++) {
    uint64_t found = 0;
    int cur = d % 15, nxt = (d + 1) % 15;
#pragma omp parallel for schedule(dynamic, 1) reduction(+:found)
    for (uint64_t c0 = 0; c0 < TOTAL; c0 += CHUNK) {
      uint64_t end = c0 + CHUNK < TOTAL ? c0 + CHUNK : TOTAL;
      for (uint64_t i = c0; i < end; i++) {
        if (getN(d1, i) != cur) continue;
        int cp, ep, sp;
        decode(i, &cp, &ep, &sp);
        for (int m = 0; m < NMOVES; m++) {
          uint64_t j = encode(cpR[cp][m], epR[ep][m], spR[sp][m]);
          if (getN(d1, j) == 15) found += lowerN(d1, j, nxt);
        }
      }
    }
    fprintf(stderr, "solution depth %d: %lu\n", d + 1, found);
    if (!found) break;
  }
  // States at depth <= 3 share stored values with depths 15..18; list them explicitly.
  static uint64_t shallow[1024];
  static int shallowDepth[1024];
  int nsh = 0;
  shallow[nsh] = encode(rankN(ident, 8), rankN(ident, 8), 0);
  shallowDepth[nsh++] = 0;
  for (int k = 0; k < nsh; k++) {
    if (shallowDepth[k] == 3) continue;
    int cp, ep, sp;
    decode(shallow[k], &cp, &ep, &sp);
    for (int m = 0; m < NMOVES; m++) {
      uint64_t j = encode(cpR[cp][m], epR[ep][m], spR[sp][m]);
      int dup = 0;
      for (int x = 0; x < nsh && !dup; x++) dup = shallow[x] == j;
      if (!dup) { shallow[nsh] = j; shallowDepth[nsh++] = shallowDepth[k] + 1; }
    }
  }
  for (int a = 1; a < nsh; a++) {
    uint64_t key = shallow[a];
    int kd = shallowDepth[a], b = a - 1;
    while (b >= 0 && shallow[b] > key) { shallow[b + 1] = shallow[b]; shallowDepth[b + 1] = shallowDepth[b]; b--; }
    shallow[b + 1] = key;
    shallowDepth[b + 1] = kd;
  }
  fprintf(stderr, "shallow states %d\n", nsh);

  // NISS BFS: seeded with coset distance, expanded by premoves (left multiplication).
#pragma omp parallel for schedule(dynamic, 1)
  for (uint64_t c0 = 0; c0 < TOTAL; c0 += CHUNK) {
    uint64_t end = c0 + CHUNK < TOTAL ? c0 + CHUNK : TOTAL;
    for (uint64_t i = c0; i < end; i += 2) {
      int cp, ep, sp, v[2];
      for (int k = 0; k < 2; k++) {
        decode(i + k, &cp, &ep, &sp);
        v[k] = cosetDist[cornerCoset[cp] * 70 + epMaskIdx[ep]];
      }
      d2[i >> 1] = (uint8_t)(v[0] | (v[1] << 4));
    }
  }
  for (int L = 0; L < 15; L++) {
    uint64_t lowered = 0, at = 0;
#pragma omp parallel for schedule(dynamic, 1) reduction(+:lowered, at)
    for (uint64_t c0 = 0; c0 < TOTAL; c0 += CHUNK) {
      uint64_t end = c0 + CHUNK < TOTAL ? c0 + CHUNK : TOTAL;
      for (uint64_t i = c0; i < end; i++) {
        if (getN(d2, i) != L) continue;
        at++;
        int cp, ep, sp;
        decode(i, &cp, &ep, &sp);
        for (int m = 0; m < NMOVES; m++) {
          uint64_t j = encode(cpL[cp][m], epL[ep][m], spL[sp][m]);
          if (getN(d2, j) > L + 1) lowered += lowerN(d2, j, L + 1);
        }
      }
    }
    fprintf(stderr, "niss level %d: %lu final, %lu lowered\n", L, at, lowered);
    if (!at && !lowered && L > 14) break;
  }

  // Aggregate per coset: counts[coset][solution][niss].
  int nt = omp_get_max_threads();
  size_t cells = (size_t)420 * 70 * MAXD * MAXN;
  uint32_t *tc = calloc((size_t)nt * cells, sizeof(uint32_t));
  uint64_t *total = calloc(cells, sizeof(uint64_t));
#pragma omp parallel
  {
    uint32_t *mine = tc + (size_t)omp_get_thread_num() * cells;
#pragma omp for schedule(dynamic, 1)
    for (uint64_t c0 = 0; c0 < TOTAL; c0 += CHUNK) {
      uint64_t end = c0 + CHUNK < TOTAL ? c0 + CHUNK : TOTAL;
      for (uint64_t i = c0; i < end; i++) {
        int cp, ep, sp;
        decode(i, &cp, &ep, &sp);
        int c = cornerCoset[cp] * 70 + epMaskIdx[ep];
        int s = getN(d1, i);
        if (s <= 3) {
          int lo = 0, hi = nsh - 1, depth = s + 15;
          while (lo <= hi) {
            int mid = (lo + hi) / 2;
            if (shallow[mid] == i) { depth = shallowDepth[mid]; break; }
            if (shallow[mid] < i) lo = mid + 1; else hi = mid - 1;
          }
          s = depth;
        }
        mine[((size_t)c * MAXD + s) * MAXN + getN(d2, i)]++;
      }
    }
  }
  for (int t = 0; t < nt; t++) for (size_t k = 0; k < cells; k++) total[k] += tc[(size_t)t * cells + k];

  FILE *out = fopen(outPath, "w");
  for (int c = 0; c < 420 * 70; c++) {
    char path[256] = "";
    int moves[64], n = 0;
    for (int x = c; x != start; x = parent[x]) moves[n++] = parentMove[x];
    for (int k = n - 1; k >= 0; k--) { strcat(path, MOVE_NAMES[moves[k]]); if (k) strcat(path, " "); }
    fprintf(out, "%d|%d|%s|", c, cosetDist[c], path);
    for (int s = 0; s < MAXD; s++) for (int k = 0; k < MAXN; k++) {
      uint64_t v = total[((size_t)c * MAXD + s) * MAXN + k];
      if (v) fprintf(out, "%d:%d:%lu ", s, k, v);
    }
    fprintf(out, "\n");
  }
  fclose(out);
  fprintf(stderr, "done\n");
  return 0;
}
