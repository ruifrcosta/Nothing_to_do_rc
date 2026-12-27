package com.osam.nothing.watch

import android.app.Activity
import android.os.Bundle
import android.widget.Toast
import com.osam.nothing.watch.data.Format
import com.osam.nothing.watch.data.WatchStore

/** Aberta pelo botão do mosaico Hoje: regista um copo de água e fecha. */
class AddWaterActivity : Activity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val glass = WatchStore.water(this).glass
        Actions.addWater(this, glass)
        Toast.makeText(this, "Mais ${Format.ml(glass)} de água", Toast.LENGTH_SHORT).show()
        finish()
    }
}
