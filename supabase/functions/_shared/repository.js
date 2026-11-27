export function createRepository(client) {
  const check = ({ data, error }) => { if (error) throw error; return data }
  async function all(table, owner, columns, configure = q => q) {
    const result = []
    for (let page = 0; ; page++) {
      const rows = check(await configure(client.from(table).select(columns).eq('user_id', owner)).order('id').range(page * 1000, page * 1000 + 999)) || []
      result.push(...rows)
      if (rows.length < 1000) return result
    }
  }
  return {
    async context(owner) {
      const [categories, metadata] = await Promise.all([
        all('categories', owner, 'kind,name,id'),
        client.from('app_metadata').select('value').eq('user_id', owner).eq('key', 'app_settings').maybeSingle(),
      ])
      return { categories, settings: check(metadata)?.value || {} }
    },
    history: owner => all('transactions', owner, 'id,type,amount,date,merchant,category,sub_category', q => q.eq('recurring_skipped', false).order('date', { ascending: false })),
    sameDay: (owner, date) => all('transactions', owner, 'id,type,amount,date,merchant,category,sub_category', q => q.eq('recurring_skipped', false).eq('date', date)),
    async byId(owner, id) { return check(await client.from('transactions').select('*').eq('user_id', owner).eq('id', id).maybeSingle()) },
    async insert(row) { return check(await client.from('transactions').insert(row).select('*').single()) },
  }
}
