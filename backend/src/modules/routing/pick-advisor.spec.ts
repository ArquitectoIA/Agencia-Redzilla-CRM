import { pickAdvisor, type AdvisorCandidate } from './pick-advisor.js';

const a = (userId: string, presence: AdvisorCandidate['presence'] = 'ONLINE', attentionScore = 90): AdvisorCandidate => ({ userId, presence, attentionScore });

describe('pickAdvisor (reparto por turno, carga y puntaje)', () => {
  it('solo asigna a asesores conectados', () => {
    expect(pickAdvisor([a('u1', 'OFFLINE'), a('u2', 'BUSY')], { load: new Map() })).toBeNull();
    expect(pickAdvisor([a('u1', 'OFFLINE'), a('u2')], { load: new Map() })).toBe('u2');
  });

  it('prefiere al de menor carga', () => {
    const load = new Map([
      ['u1', 5],
      ['u2', 1],
    ]);
    expect(pickAdvisor([a('u1'), a('u2')], { load })).toBe('u2');
  });

  it('rota por turno entre iguales', () => {
    const team = [a('u1'), a('u2'), a('u3')];
    expect(pickAdvisor(team, { load: new Map(), lastAssignedUserId: 'u1' })).toBe('u2');
    expect(pickAdvisor(team, { load: new Map(), lastAssignedUserId: 'u3' })).toBe('u1');
  });

  it('quien tiene puntaje bajo el umbral recibe menos leads', () => {
    expect(pickAdvisor([a('u1', 'ONLINE', 40), a('u2', 'ONLINE', 80)], { load: new Map([['u2', 3]]) })).toBe('u2');
  });

  it('excluye a quien dejó vencer el SLA', () => {
    expect(pickAdvisor([a('u1'), a('u2')], { load: new Map(), exclude: ['u1'] })).toBe('u2');
    expect(pickAdvisor([a('u1')], { load: new Map(), exclude: ['u1'] })).toBeNull();
  });
});
