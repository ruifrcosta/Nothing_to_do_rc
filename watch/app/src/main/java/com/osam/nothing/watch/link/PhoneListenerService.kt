package com.osam.nothing.watch.link

import com.google.android.gms.wearable.DataEvent
import com.google.android.gms.wearable.DataEventBuffer
import com.google.android.gms.wearable.DataMapItem
import com.google.android.gms.wearable.WearableListenerService
import com.osam.nothing.watch.Refresh
import com.osam.nothing.watch.data.WatchStore

/** Recebe o estado do telefone mesmo com a app fechada e actualiza mosaicos e complicações. */
class PhoneListenerService : WearableListenerService() {
    override fun onDataChanged(dataEvents: DataEventBuffer) {
        var changed = false
        for (event in dataEvents) {
            if (event.type != DataEvent.TYPE_CHANGED) continue
            val item = event.dataItem
            if (item.uri.path != Link.STATE_PATH) continue
            val json = DataMapItem.fromDataItem(item).dataMap.getString("json") ?: continue
            if (WatchStore.savePhone(this, json)) changed = true
        }
        if (changed) Refresh.all(this)
        // O telefone está ao alcance: aproveita para entregar o que ficou em fila.
        Link.flushAsync(this)
    }
}
