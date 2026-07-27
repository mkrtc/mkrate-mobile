declare module '@mkrate/relay-protocol/conformance/manifest.json' {
  const manifest: {
    protocolEpoch: string;
    protocolVersion: number;
    packageVersion: string;
    fixtureClassCount: number;
    requiredFixtureClassCount: number;
    fixtureSetDigestSha256: string;
    sourceCommit: string;
    sourceTreeState: 'clean' | 'dirty';
  };
  export default manifest;
}
