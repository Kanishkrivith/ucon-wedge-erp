'use client';

import ProcessLaborView from './_components/ProcessLaborView';

export default function ProcessLaborPage() {
  return (
    <div style={{ background: '#f4f6f9', minHeight: 'calc(100vh - 72px)', padding: '18px 22px 48px' }}>
      <div style={{ maxWidth: 1620, margin: '0 auto' }}>
        <ProcessLaborView embedded={false} />
      </div>
    </div>
  );
}
