/**
 * Minimal, dependency-free PDF 1.4 slide deck builder used exclusively in Local
 * Preview Mode so PDF.js renders genuine multi-page vector academic slides
 * before real PDFs are uploaded to Supabase Storage.
 */

export interface SampleSlideSpec {
  heading: string;
  subheading: string;
  bullets: string[];
  formula?: string;
}

function escapePdfText(input: string): string {
  return input
    .replace(/\\/g, '\\\\')
    .replace(/\(/g, '\\(')
    .replace(/\)/g, '\\)')
    .replace(/[^\x20-\x7E]/g, ' ');
}

function wrapLine(text: string, maxChars: number): string[] {
  const words = text.split(/\s+/);
  const lines: string[] = [];
  let current = '';
  for (const word of words) {
    if ((current + ' ' + word).trim().length > maxChars) {
      if (current) lines.push(current.trim());
      current = word;
    } else {
      current = `${current} ${word}`.trim();
    }
  }
  if (current) lines.push(current.trim());
  return lines;
}

export function buildSampleLecturePdf(params: {
  courseCode: string;
  deckTitle: string;
  slides: SampleSlideSpec[];
}): Uint8Array {
  const width = 792; // 11 in landscape slide
  const height = 540; // 7.5 in
  const objects: string[] = [];

  // 1: Catalog, 2: Pages, 3: Helvetica Regular, 4: Helvetica Bold, 5: Courier
  const pageCount = params.slides.length;
  const pageObjectIds: number[] = [];
  for (let i = 0; i < pageCount; i += 1) {
    pageObjectIds.push(6 + i * 2);
  }

  objects.push('<< /Type /Catalog /Pages 2 0 R >>');
  objects.push(
    `<< /Type /Pages /Kids [${pageObjectIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${pageCount} >>`,
  );
  objects.push('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>');
  objects.push('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>');
  objects.push('<< /Type /Font /Subtype /Type1 /BaseFont /Courier-Bold >>');

  params.slides.forEach((slide, idx) => {
    const pageObjId = 6 + idx * 2;
    const contentObjId = pageObjId + 1;

    const ops: string[] = [];
    // Dark slate architectural slide canvas
    ops.push('0.055 0.082 0.145 rg');
    ops.push(`0 0 ${width} ${height} re f`);

    // Subtle elevated header panel
    ops.push('0.086 0.125 0.212 rg');
    ops.push(`36 ${height - 122} ${width - 72} 86 re f`);

    // Cobalt top hairline rule
    ops.push('0.231 0.510 0.965 rg');
    ops.push(`36 ${height - 36} ${width - 72} 3 re f`);

    // Course + Slide number eyebrow
    ops.push('BT');
    ops.push('/F3 11 Tf');
    ops.push('0.506 0.549 0.973 rg');
    ops.push(`56 ${height - 62} Td`);
    ops.push(
      `(${escapePdfText(`${params.courseCode}  |  ${params.deckTitle}  |  SLIDE ${idx + 1} / ${pageCount}`)}) Tj`,
    );
    ops.push('ET');

    // Slide Title
    ops.push('BT');
    ops.push('/F2 24 Tf');
    ops.push('0.973 0.980 0.988 rg');
    ops.push(`56 ${height - 96} Td`);
    ops.push(`(${escapePdfText(slide.heading)}) Tj`);
    ops.push('ET');

    // Subheading
    ops.push('BT');
    ops.push('/F1 14 Tf');
    ops.push('0.580 0.639 0.722 rg');
    ops.push(`56 ${height - 156} Td`);
    ops.push(`(${escapePdfText(slide.subheading)}) Tj`);
    ops.push('ET');

    // Bullet points
    let cursorY = height - 204;
    for (const bullet of slide.bullets) {
      const wrapped = wrapLine(bullet, 74);
      wrapped.forEach((line, lineIdx) => {
        ops.push('BT');
        ops.push('/F1 15 Tf');
        ops.push('0.886 0.910 0.941 rg');
        ops.push(`${lineIdx === 0 ? 58 : 74} ${cursorY} Td`);
        ops.push(`(${escapePdfText(lineIdx === 0 ? `-  ${line}` : line)}) Tj`);
        ops.push('ET');
        cursorY -= 24;
      });
      cursorY -= 10;
    }

    // Optional formula / key equation callout box
    if (slide.formula) {
      const boxY = Math.max(76, cursorY - 42);
      ops.push('0.102 0.149 0.255 rg');
      ops.push(`56 ${boxY} ${width - 112} 48 re f`);
      ops.push('0.231 0.510 0.965 RG 1 w');
      ops.push(`56 ${boxY} ${width - 112} 48 re S`);
      ops.push('BT');
      ops.push('/F3 13 Tf');
      ops.push('0.220 0.741 0.973 rg');
      ops.push(`74 ${boxY + 19} Td`);
      ops.push(`(${escapePdfText(slide.formula)}) Tj`);
      ops.push('ET');
    }

    // Footer bar
    ops.push('BT');
    ops.push('/F1 10 Tf');
    ops.push('0.392 0.455 0.545 rg');
    ops.push(`56 32 Td`);
    ops.push('(Multi-Classroom Academic Hub  -  Interactive PDF.js Slide Deck) Tj');
    ops.push('ET');

    const stream = ops.join('\n');
    objects.push(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${width} ${height}] /Resources << /Font << /F1 3 0 R /F2 4 0 R /F3 5 0 R >> >> /Contents ${contentObjId} 0 R >>`,
    );
    objects.push(`<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`);
  });

  // Serialize PDF with exact byte offsets
  let pdf = '%PDF-1.4\n';
  const offsets: number[] = [0];
  objects.forEach((obj, idx) => {
    offsets.push(pdf.length);
    pdf += `${idx + 1} 0 obj\n${obj}\nendobj\n`;
  });

  const xrefOffset = pdf.length;
  pdf += `xref\n0 ${objects.length + 1}\n`;
  pdf += '0000000000 65535 f \n';
  for (let i = 1; i < offsets.length; i += 1) {
    pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF`;

  return new TextEncoder().encode(pdf);
}

const PREVIEW_DECK_SPECS: Record<string, { courseCode: string; title: string; slides: SampleSlideSpec[] }> = {
  'file-301-1': {
    courseCode: 'CSE-301',
    title: 'Lecture 07: Dynamic Programming & State Transitions',
    slides: [
      {
        heading: 'Optimal Substructure & Overlapping Subproblems',
        subheading: 'When recursion explodes exponentially and how DP collapses redundant states.',
        bullets: [
          'A problem exhibits optimal substructure when global optima compose from optimal subproblem solutions.',
          'Overlapping subproblems mean identical recursive calls repeat across the recursion DAG.',
          'Caching each subproblem state reduces O(2^n) trees down to polynomial state-space tables.',
        ],
        formula: 'T(n) = (# distinct states) x (transition work per state)',
      },
      {
        heading: 'Top-Down Memoization vs Bottom-Up Tabulation',
        subheading: 'Comparing recursive cache lookups against topological iterative loops.',
        bullets: [
          'Memoization evaluates only reachable states on demand using a hash map or sentinel array.',
          'Tabulation eliminates call-stack overhead and enables rolling-row O(W) memory compression.',
          'Both approaches require an acyclic dependency graph over subproblem indices.',
        ],
      },
      {
        heading: '0/1 Knapsack State Formulation',
        subheading: 'Modeling binary item choices across remaining weight capacity.',
        bullets: [
          'Define dp[i][w] as maximum value achievable using the first i items with capacity <= w.',
          'Skip item i -> inherit dp[i-1][w]; take item i -> val[i] + dp[i-1][w - wt[i]].',
          'Base cases: dp[0][w] = 0 and dp[i][0] = 0 for all valid indices.',
        ],
        formula: 'dp[i][w] = max(dp[i-1][w], val[i] + dp[i-1][w - wt[i]])',
      },
      {
        heading: 'Space Optimization: Reverse Inner-Loop Invariant',
        subheading: 'Common exam pitfall: iterating capacity forward turns 0/1 into unbounded knapsack.',
        bullets: [
          'When collapsing dp[i][w] into a 1D array dp[w], iterate w strictly from W down to wt[i].',
          'Decreasing w guarantees dp[w - wt[i]] still holds row (i-1) rather than already-updated row i.',
          'Reversing loop direction silently allows reusing the same item multiple times.',
        ],
        formula: 'for w = W downto wt[i]:  dp[w] = max(dp[w], val[i] + dp[w - wt[i]])',
      },
      {
        heading: 'Longest Common Subsequence & Reconstruction',
        subheading: 'Recovering the actual solution path from parent pointers.',
        bullets: [
          'Match case (A[i] == B[j]): diagonal step 1 + dp[i-1][j-1].',
          'Mismatch case: take max(dp[i-1][j], dp[i][j-1]) without advancing both pointers.',
          'Backtrack from (m, n) to (0, 0) in O(m + n) time to reconstruct the subsequence.',
        ],
        formula: 'LCS(i, j) = (A[i] == B[j]) ? 1 + LCS(i-1, j-1) : max(LCS(i-1, j), LCS(i, j-1))',
      },
      {
        heading: 'Interval DP: Matrix Chain Multiplication',
        subheading: 'Why subproblems must be ordered by increasing interval length L = j - i + 1.',
        bullets: [
          'Let dp[i][j] be minimum scalar multiplications to compute matrices A_i .. A_j.',
          'Try every split point k in [i, j-1] and add boundary cost p[i-1] * p[k] * p[j].',
          'Total states O(n^2) with O(n) transition loop yields O(n^3) runtime.',
        ],
        formula: 'dp[i][j] = min_{i <= k < j} ( dp[i][k] + dp[k+1][j] + p[i-1] * p[k] * p[j] )',
      },
      {
        heading: 'Bitmask DP & Traveling Salesperson Reduction',
        subheading: 'Encoding visited subsets into a single 32-bit integer state.',
        bullets: [
          'Represent subset S of visited cities as bitmask mask in [0, 2^n - 1].',
          'State dp[mask][u] stores minimum tour cost visiting S and ending at node u.',
          'Reduces naive O(n!) permutation search to O(n^2 * 2^n), practical up to n <= 20.',
        ],
        formula: 'dp[mask | (1<<v)][v] = min(dp[mask | (1<<v)][v], dp[mask][u] + cost[u][v])',
      },
      {
        heading: 'Exam Checklist & Complexity Pitfalls',
        subheading: 'Five-step blueprint for deriving any DP recurrence under exam pressure.',
        bullets: [
          '1. State clearly in English what dp[state] represents before writing equations.',
          '2. Verify base cases and impossible-state sentinels (+INF / -INF).',
          '3. Confirm topological evaluation order so every RHS term is computed first.',
          '4. Analyze both time and memory complexity; check if rolling rows apply.',
        ],
      },
    ],
  },
  'file-301-2': {
    courseCode: 'CSE-301',
    title: 'Student Notes: Greedy vs DP Proof Patterns',
    slides: [
      {
        heading: 'Greedy Choice Property vs DP',
        subheading: 'Quick side-by-side comparison compiled by Class Rep.',
        bullets: [
          'Greedy commits to one locally optimal choice without revisiting alternatives.',
          'Prove greedy correctness via an exchange argument showing any optimum transforms safely.',
          'If a counterexample breaks the exchange step (e.g. arbitrary coin denominations), switch to DP.',
        ],
      },
      {
        heading: 'Activity Selection & Interval Scheduling',
        subheading: 'Sorting by earliest finish time maximizes remaining schedule capacity.',
        bullets: [
          'Sort intervals by end time f_i in O(n log n) and greedily pick non-overlapping jobs.',
          'Weighted interval scheduling breaks greedy and requires binary-search + DP.',
        ],
        formula: 'dp[i] = max(dp[i-1], weight[i] + dp[prevCompatible(i)])',
      },
      {
        heading: 'Huffman Coding & Prefix-Free Trees',
        subheading: 'Min-heap greedy merges minimize expected codeword length.',
        bullets: [
          'Always merge the two lowest-frequency symbols into an internal parent node.',
          'Runs in O(n log n) using a binary priority queue.',
        ],
      },
      {
        heading: 'Practice Problem Hints',
        subheading: 'Common midterm traps to double-check before Friday.',
        bullets: [
          'Check whether fractional items are allowed (Greedy) or discrete 0/1 (DP).',
          'Always trace a 3-item counterexample before trusting an intuitive greedy sort.',
        ],
      },
    ],
  },
  'file-304-1': {
    courseCode: 'CSE-304',
    title: 'Lecture 05: B+ Trees, Composite Indexes & Query Plans',
    slides: [
      {
        heading: 'Disk I/O & Why Balanced B+ Trees Dominate',
        subheading: 'Minimizing random page reads with high fan-out internal nodes.',
        bullets: [
          'Each B+ tree node aligns to an 8 KB PostgreSQL disk page.',
          'High branching factor keeps 100M+ rows within 3 to 4 tree levels.',
          'All row pointers live at leaf level linked doubly for fast range scans.',
        ],
      },
      {
        heading: 'Leftmost Prefix Rule for Composite Indexes',
        subheading: 'Why column ordering in CREATE INDEX (a, b) changes query latency.',
        bullets: [
          'An index on (class_id, created_at DESC) accelerates WHERE class_id = ? ORDER BY created_at.',
          'Filtering only on created_at cannot seek efficiently from the root of (class_id, created_at).',
          'Place equality predicates first, followed by range/sort columns.',
        ],
        formula: 'CREATE INDEX idx_files_class_created ON files (class_id, created_at DESC);',
      },
      {
        heading: 'Index-Only Scans & Visibility Maps',
        subheading: 'Eliminating heap table fetches when all SELECT columns sit in the index.',
        bullets: [
          'PostgreSQL consults the visibility map to skip heap lookups on clean pages.',
          'Use INCLUDE (col) to attach non-key payload columns for covering indexes.',
        ],
      },
      {
        heading: 'Reading EXPLAIN (ANALYZE, BUFFERS)',
        subheading: 'Spotting sequential scans, bitmap heap scans, and stale planner stats.',
        bullets: [
          'Compare estimated rows vs actual rows; large skew signals needing ANALYZE.',
          'Shared hit = buffer cache; shared read = disk page fetch.',
        ],
      },
      {
        heading: 'pgvector HNSW Indexing for Embeddings',
        subheading: 'Hierarchical Navigable Small World graphs for cosine similarity.',
        bullets: [
          'Approximate nearest-neighbor graph avoids O(N) vector full-scans.',
          'Pair class_id filtering with HNSW cosine distance (<=>) for isolated RAG search.',
        ],
        formula: 'ORDER BY embedding <=> query_embedding LIMIT 6',
      },
    ],
  },
  'sim-lecture-08': {
    courseCode: 'SIM-401',
    title: 'Lecture 08: Distributed Consensus & ACID Transactions (Sample PDF)',
    slides: [
      {
        heading: '1. Distributed State & Fault Models',
        subheading: 'Why single-node ACID guarantees break across partitioned networks.',
        bullets: [
          'Crash-stop vs crash-recovery vs Byzantine failure assumptions.',
          'Asynchronous networks have no upper bound on message delivery delay.',
          'Safety (nothing bad happens) vs Liveness (something good eventually happens).',
        ],
      },
      {
        heading: '2. CAP Theorem & Consistency Spectra',
        subheading: 'Choosing linearizability vs availability under network partitions.',
        bullets: [
          'Under a partition P, a system must choose Consistency (C) or Availability (A).',
          'Linearizability enforces a real-time global ordering on reads and writes.',
          'Eventual consistency relaxes recency in favor of low-latency writes.',
        ],
      },
      {
        heading: '3. Leader Election & Term Monotonicity',
        subheading: 'Randomized election timeouts prevent split-vote livelocks.',
        bullets: [
          'Each term acts as a logical clock; stale leaders step down immediately.',
          'A candidate needs votes from a strict majority quorum (N/2 + 1).',
          'Heartbeats reset follower timers to preserve stable leadership.',
        ],
      },
      {
        heading: '4. Paxos Prepare/Promise Quorum Intersection Proof',
        subheading: 'Dense invariant proof: why any two majority quorums preserve chosen values.',
        bullets: [
          'Phase 1a Prepare(n) must exceed every acceptor highest promised proposal n_p.',
          'Phase 2a Accept(n, v) MUST adopt the value v of the highest-numbered accepted proposal returned.',
          'Quorum intersection Q1 intersect Q2 != empty guarantees every future proposer observes v.',
        ],
        formula: 'For all n_prime > n: every Phase 1b quorum returns max_accepted >= (n, v)',
      },
      {
        heading: '5. Log Replication & Commitment Edge Cases',
        subheading: 'Figure 8 safety trap: why leaders never commit entries from prior terms by count alone.',
        bullets: [
          'PrevLogIndex and PrevLogTerm enforce inductive log matching across replicas.',
          'A new leader commits prior-term entries indirectly by committing a current-term entry.',
          'Conflicting uncommitted follower suffixes are truncated safely.',
        ],
      },
      {
        heading: '6. Two-Phase Commit Blocking & Recovery Invariants',
        subheading: 'Analyzing coordinator crash windows between Prepared and Committed states.',
        bullets: [
          'Once a participant votes YES and writes a PREPARE WAL record, it holds locks indefinitely.',
          'If coordinator crashes before broadcasting COMMIT/ABORT, participants enter an uncertain state.',
          'Three-Phase Commit removes blocking only under synchronous failure assumptions.',
        ],
        formula: 'WAL_force(PREPARE) < Vote(YES) => Uncertain Window persists until Coordinator Recovers',
      },
      {
        heading: '7. MVCC & Snapshot Isolation Anomalies',
        subheading: 'Understanding write skew when concurrent transactions read disjoint rows.',
        bullets: [
          'Readers never block writers under Multi-Version Concurrency Control.',
          'Snapshot Isolation prevents dirty reads and non-repeatable reads, but allows write skew.',
          'Serializable Snapshot Isolation (SSI) detects rw-antidependency cycles.',
        ],
      },
      {
        heading: '8. Summary & Exam Verification Checklist',
        subheading: 'Quick review anchors before the viva and lab assessment.',
        bullets: [
          'Re-verify Slide 4 quorum intersection and Slide 6 coordinator crash recovery.',
          'Distinguish consensus safety from liveness under message drops.',
          'Use the AI Study Assistant in Hint Mode to practice proof steps.',
        ],
      },
    ],
  },
};

export function getPreviewPdfBytes(fileId: string, fallbackTitle: string, courseCode = 'COURSE'): Uint8Array {
  const spec =
    PREVIEW_DECK_SPECS[fileId] ??
    (fallbackTitle.includes('Distributed Consensus') ? PREVIEW_DECK_SPECS['sim-lecture-08'] : undefined);
  if (spec) {
    return buildSampleLecturePdf({
      courseCode: spec.courseCode,
      deckTitle: spec.title,
      slides: spec.slides,
    });
  }
  return buildSampleLecturePdf({
    courseCode,
    deckTitle: fallbackTitle,
    slides: [
      {
        heading: fallbackTitle,
        subheading: 'Uploaded slide deck preview (Local Preview Mode).',
        bullets: [
          'Your PDF is indexed and tracked page-by-page inside the PDF.js reader.',
          'Navigate across pages to observe idle-protected active seconds and revisit loop tracking.',
          'Toggle "I\'m stuck on this page" to see live updates in the Teacher 3D Confusion Heatmap.',
        ],
      },
      {
        heading: 'Core Definitions & Notation',
        subheading: 'Structured slide overview for rapid section study.',
        bullets: [
          'Formal definitions establish invariants verified during lecture proofs.',
          'Review worked examples carefully and flag any unclear transitions.',
        ],
      },
      {
        heading: 'Worked Example & Verification',
        subheading: 'Step-by-step walkthrough of boundary conditions.',
        bullets: [
          'Check base constraints before generalizing to larger problem sizes.',
          'Compare empirical timing against asymptotic bounds.',
        ],
      },
      {
        heading: 'Summary & Next Lecture Prep',
        subheading: 'Key takeaways for upcoming quiz and lab evaluation.',
        bullets: [
          'Revisit highlighted formulas prior to the weekly recitation.',
          'Use the AI Study Assistant in Phase 3 to ask questions cited to exact slides.',
        ],
      },
    ],
  });
}
