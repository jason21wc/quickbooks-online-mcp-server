/** @type {import('ts-jest').JestConfigWithTsJest} */
export default {
  preset: 'ts-jest/presets/default-esm',
  testEnvironment: 'node',
  roots: ['<rootDir>/tests'],
  testMatch: ['**/*.test.ts'],
  moduleFileExtensions: ['ts', 'js', 'json'],
  collectCoverage: true,
  coverageDirectory: 'coverage',
  coverageReporters: ['text', 'lcov', 'html'],
  collectCoverageFrom: [
    'src/**/*.ts',
    '!src/**/*.d.ts',
    '!src/types/**/*.ts',
  ],
  // The schema-strictness test imports every tool file, which (under ts-jest ESM)
  // makes the whole src tree visible to coverage for the first time — previously
  // un-imported files were invisible, not 0%. Path-scoped thresholds below are
  // RATCHET FLOORS at measured 2026-07-05 levels: raise them as tests are added;
  // never lower them. Files outside these paths stay at the 100% global gate.
  coverageThreshold: {
    global: {
      branches: 100,
      functions: 100,
      lines: 100,
      statements: 100,
    },
    './src/tools/': {
      lines: 55,
      functions: 1,
    },
    './src/handlers/': {
      lines: 74,
      functions: 69,
    },
    './src/clients/': {
      lines: 16,
    },
  },
  moduleNameMapper: {
    '^(\\.{1,2}/.*)\\.js$': '$1',
  },
  transform: {
    '^.+\\.ts$': [
      'ts-jest',
      {
        useESM: true,
        tsconfig: 'tsconfig.test.json',
      },
    ],
  },
  extensionsToTreatAsEsm: ['.ts'],
  setupFilesAfterEnv: ['<rootDir>/tests/setup.ts'],
  clearMocks: true,
  restoreMocks: true,
};
