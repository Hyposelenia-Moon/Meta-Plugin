export async function getTargetUid (e) {
  if (e.msg) throw new Error('不应把命令正文交给账号解析器')
  if (e.prompted) e._replyNeedUid = true
  return e.boundUid || false
}
