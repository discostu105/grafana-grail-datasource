// Unit tests for the DataSource methods that carry non-trivial logic:
// template-variable interpolation, ad-hoc filter collection, and the
// frame → MetricFindValue extraction in metricFindQuery.
//
// @grafana/runtime is mocked so the class can be exercised without a live
// backend: the base class is a thin stub and getTemplateSrv/getBackendSrv
// return jest mocks we configure per test.

jest.mock('@grafana/runtime', () => {
  const { of } = require('rxjs');
  const replace = jest.fn((s: string) => s);
  const getVariables = jest.fn(() => []);
  const get = jest.fn();
  const post = jest.fn();
  return {
    __esModule: true,
    DataSourceWithBackend: class {
      uid: string;
      name: string;
      constructor(instanceSettings: { uid: string; name: string }) {
        this.uid = instanceSettings.uid;
        this.name = instanceSettings.name;
      }
      query() {
        return of({ data: [] });
      }
    },
    getTemplateSrv: () => ({ replace, getVariables }),
    getBackendSrv: () => ({ get, post }),
  };
});

import { of } from 'rxjs';
import { getTemplateSrv } from '@grafana/runtime';
import { DataSource } from './datasource';

type TemplateSrvMock = { replace: jest.Mock; getVariables: jest.Mock };

function templateSrv(): TemplateSrvMock {
  return getTemplateSrv() as unknown as TemplateSrvMock;
}

function makeDs(jsonData: Record<string, unknown> = {}): DataSource {
  return new DataSource({ uid: 'grail-uid', name: 'Grail', jsonData } as never);
}

beforeEach(() => {
  const ts = templateSrv();
  ts.replace.mockReset();
  ts.replace.mockImplementation((s: string) => s);
  ts.getVariables.mockReset();
  ts.getVariables.mockReturnValue([]);
});

describe('applyTemplateVariables', () => {
  it('interpolates the DQL query through templateSrv (csv format)', () => {
    const ts = templateSrv();
    ts.replace.mockImplementation((s: string) => s.replace('$svc', 'cartservice'));
    const ds = makeDs();

    const out = ds.applyTemplateVariables(
      { refId: 'A', dqlQuery: 'fetch logs | filter service.name == "$svc"' } as never,
      {}
    );

    expect(out.dqlQuery).toBe('fetch logs | filter service.name == "cartservice"');
    expect(ts.replace).toHaveBeenCalledWith('fetch logs | filter service.name == "$svc"', {}, 'csv');
    expect(out.adhocFilters).toEqual([]);
  });

  it('leaves an empty query untouched (no interpolation call)', () => {
    const ts = templateSrv();
    const ds = makeDs();
    const out = ds.applyTemplateVariables({ refId: 'A', dqlQuery: '' } as never, {});
    expect(out.dqlQuery).toBe('');
    expect(ts.replace).not.toHaveBeenCalled();
  });

  it('stamps ad-hoc filters that target this datasource by uid', () => {
    templateSrv().getVariables.mockReturnValue([
      {
        type: 'adhoc',
        datasource: { uid: 'grail-uid' },
        filters: [
          { key: 'host.name', operator: '=', value: 'h1' },
          { key: 'service.name', operator: '!=', value: 'noisy' },
        ],
      },
    ]);
    const out = makeDs().applyTemplateVariables({ refId: 'A', dqlQuery: 'fetch logs' } as never, {});
    expect(out.adhocFilters).toEqual([
      { key: 'host.name', operator: '=', value: 'h1' },
      { key: 'service.name', operator: '!=', value: 'noisy' },
    ]);
  });

  it('collects global (datasource-less) ad-hoc filters', () => {
    templateSrv().getVariables.mockReturnValue([
      { type: 'adhoc', datasource: null, filters: [{ key: 'k', operator: '=', value: 'v' }] },
    ]);
    const out = makeDs().applyTemplateVariables({ refId: 'A', dqlQuery: 'fetch logs' } as never, {});
    expect(out.adhocFilters).toEqual([{ key: 'k', operator: '=', value: 'v' }]);
  });

  it('ignores ad-hoc variables targeting a different datasource', () => {
    templateSrv().getVariables.mockReturnValue([
      { type: 'adhoc', datasource: { uid: 'other-uid' }, filters: [{ key: 'k', operator: '=', value: 'v' }] },
    ]);
    const out = makeDs().applyTemplateVariables({ refId: 'A', dqlQuery: 'fetch logs' } as never, {});
    expect(out.adhocFilters).toEqual([]);
  });

  it('ignores non-adhoc variables', () => {
    templateSrv().getVariables.mockReturnValue([{ type: 'query', name: 'foo' }]);
    const out = makeDs().applyTemplateVariables({ refId: 'A', dqlQuery: 'fetch logs' } as never, {});
    expect(out.adhocFilters).toEqual([]);
  });

  it('skips filter rows missing a key or value, and defaults the operator to "="', () => {
    templateSrv().getVariables.mockReturnValue([
      {
        type: 'adhoc',
        datasource: { uid: 'grail-uid' },
        filters: [
          { operator: '=', value: 'orphan' }, // no key → dropped
          { key: 'missing', operator: '=' }, // no value → dropped
          { key: 'k', value: 'v' }, // no operator → defaults to '='
        ],
      },
    ]);
    const out = makeDs().applyTemplateVariables({ refId: 'A', dqlQuery: 'fetch logs' } as never, {});
    expect(out.adhocFilters).toEqual([{ key: 'k', operator: '=', value: 'v' }]);
  });
});

describe('metricFindQuery', () => {
  it('returns [] for empty / whitespace queries', async () => {
    const ds = makeDs();
    expect(await ds.metricFindQuery('')).toEqual([]);
    expect(await ds.metricFindQuery('   ')).toEqual([]);
  });

  it('extracts text/value columns and dedupes', async () => {
    const ds = makeDs();
    const frame = {
      fields: [
        { name: 'time', values: [1, 2, 3] },
        { name: 'text', values: ['a', 'b', 'a'] },
        { name: 'value', values: [10, 20, 10] },
      ],
    };
    jest.spyOn(ds, 'query').mockReturnValue(of({ data: [frame] }) as never);

    expect(await ds.metricFindQuery('fetch metric.series')).toEqual([
      { text: 'a', value: 10 },
      { text: 'b', value: 20 },
    ]);
  });

  it('falls back to the first non-time column when no text/value fields exist', async () => {
    const ds = makeDs();
    const frame = {
      fields: [
        { name: 'time', values: [1, 2, 3] },
        { name: 'host', values: ['h1', 'h2', 'h1'] },
      ],
    };
    jest.spyOn(ds, 'query').mockReturnValue(of({ data: [frame] }) as never);

    expect(await ds.metricFindQuery('fetch ...')).toEqual([
      { text: 'h1', value: 'h1' },
      { text: 'h2', value: 'h2' },
    ]);
  });

  it('skips null / empty text cells', async () => {
    const ds = makeDs();
    const frame = { fields: [{ name: 'name', values: ['x', null, '', 'y'] }] };
    jest.spyOn(ds, 'query').mockReturnValue(of({ data: [frame] }) as never);

    expect(await ds.metricFindQuery('fetch ...')).toEqual([
      { text: 'x', value: 'x' },
      { text: 'y', value: 'y' },
    ]);
  });

  it('supports the legacy Vector values shape (.get / .length)', async () => {
    const ds = makeDs();
    const arr = ['a', 'b'];
    const vector = { get: (i: number) => arr[i], length: arr.length };
    const frame = { fields: [{ name: 'text', values: vector }] };
    jest.spyOn(ds, 'query').mockReturnValue(of({ data: [frame] }) as never);

    expect(await ds.metricFindQuery('fetch ...')).toEqual([
      { text: 'a', value: 'a' },
      { text: 'b', value: 'b' },
    ]);
  });

  it('returns [] when the response has no frames or no usable fields', async () => {
    const ds = makeDs();
    const spy = jest.spyOn(ds, 'query');

    spy.mockReturnValue(of({ data: [] }) as never);
    expect(await ds.metricFindQuery('fetch ...')).toEqual([]);

    spy.mockReturnValue(of({ data: [{ fields: [{ name: 'time', values: [1] }] }] }) as never);
    expect(await ds.metricFindQuery('fetch ...')).toEqual([]);
  });
});
