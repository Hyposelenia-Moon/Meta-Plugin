export const Character = { get: () => ({ id: 10000046 }) }
export const Player = { get: () => player }
let player

export function setupPlayer (complete, actions) {
  const calls = []
  function update (channel) {
    const action = actions[calls.length]
    calls.push(channel)
    if (action === 'error') throw new Error('模拟刷新失败')
    if (action === 'ok') complete = true
  }
  player = {
    hasProfile: true,
    getProfile: () => ({ hasData: true, dataSource: 'mysPanel', level: 90 }),
    getAvatar: () => ({
      isProfile: true,
      getArtisDetail: () => Object.fromEntries(Array.from({ length: complete ? 5 : 1 }, (_, i) => [
        i + 1, { set: '样例', main: { title: '生命值' } }
      ]))
    }),
    refreshProfile: () => update('refreshProfile'),
    refresh: () => update('refresh'),
    refreshMysDetail: () => update('refreshMysDetail')
  }
  return calls
}
