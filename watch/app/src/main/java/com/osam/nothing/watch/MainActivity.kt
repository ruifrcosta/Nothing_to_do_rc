package com.osam.nothing.watch

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import com.osam.nothing.watch.link.Link
import com.osam.nothing.watch.ui.NothingWatchApp

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContent { NothingWatchApp() }
    }

    override fun onResume() {
        super.onResume()
        // Entrega pedidos em fila, lê o último estado e pede um novo ao telefone.
        Link.syncAsync(this)
    }
}
