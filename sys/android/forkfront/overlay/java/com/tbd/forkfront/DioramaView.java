package com.tbd.forkfront;

import java.io.InputStream;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.graphics.Color;
import android.net.Uri;
import android.view.View;
import android.view.ViewGroup;
import android.webkit.JavascriptInterface;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

/**
 * The diorama map: a WebView that draws the map as a lit 3D board with
 * three.js (see assets/diorama). It sits in map_frame just above the classic
 * map view and below the status lines, messages and command panels, so only
 * the map drawing changes. The map itself stays in NHW_Map; this class mirrors
 * it into the page and passes taps back.
 */
public class DioramaView
{
	public interface Listener
	{
		void onDioramaTap(int x, int y, boolean bLongPress);

		void onDioramaAction(int x, int y, String keys);

		void onDioramaUi(String name);
	}

	private static final String HOST = "appassets.androidplatform.net";
	private static final String PAGE = "https://" + HOST + "/diorama/index.html";

	private final Activity mContext;
	private final Listener mListener;
	private final WebView mWeb;
	private final int[][] mTile;
	private final int[][] mSpecial;
	private final StringBuilder mPending = new StringBuilder();
	private boolean mReady;
	private boolean mFlushQueued;
	private boolean mFullSync = true;
	private int mPlayerX = -1, mPlayerY = -1;
	private int mCursorX = -1, mCursorY = -1;
	private boolean mCursorOn;
	private boolean mFilters = true;
	private boolean mVisible;

	@SuppressLint({"SetJavaScriptEnabled", "AddJavascriptInterface"})
	public DioramaView(Activity context, Listener listener, int cols, int rows)
	{
		mContext = context;
		mListener = listener;
		mTile = new int[rows][cols];
		mSpecial = new int[rows][cols];
		clear();

		mWeb = new WebView(context);
		mWeb.setBackgroundColor(Color.BLACK);
		mWeb.setFocusable(false);
		mWeb.setFocusableInTouchMode(false);
		mWeb.setVerticalScrollBarEnabled(false);
		mWeb.setHorizontalScrollBarEnabled(false);
		mWeb.setOverScrollMode(View.OVER_SCROLL_NEVER);
		WebSettings s = mWeb.getSettings();
		s.setJavaScriptEnabled(true);
		s.setDomStorageEnabled(true);
		s.setAllowFileAccess(false);
		s.setAllowContentAccess(false);
		s.setMediaPlaybackRequiresUserGesture(true);
		mWeb.addJavascriptInterface(new Bridge(), "Android");
		mWeb.setWebViewClient(new WebViewClient()
		{
			@Override
			public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request)
			{
				return serve(request.getUrl());
			}

			@Override
			public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request)
			{
				return true;
			}
		});
		mWeb.setVisibility(View.GONE);

		// Index 1: above the classic map view (index 0), below the command panel layout.
		ViewGroup frame = (ViewGroup)context.findViewById(R.id.map_frame);
		frame.addView(mWeb, Math.min(1, frame.getChildCount()),
				new ViewGroup.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
		mWeb.loadUrl(PAGE);
	}

	// Serves the page, its scripts and the tile sheet from inside the app.
	private WebResourceResponse serve(Uri uri)
	{
		if(uri == null || !HOST.equals(uri.getHost()))
			return null;
		String path = uri.getPath();
		if(path == null)
			return null;
		try
		{
			InputStream in;
			String mime;
			if(path.equals("/tiles.png"))
			{
				int id = mContext.getResources().getIdentifier("default_32", "drawable", mContext.getPackageName());
				if(id == 0)
					return null;
				in = mContext.getResources().openRawResource(id);
				mime = "image/png";
			}
			else if(path.startsWith("/diorama/") && !path.contains(".."))
			{
				in = mContext.getAssets().open(path.substring(1));
				mime = path.endsWith(".html") ? "text/html" : path.endsWith(".js") ? "text/javascript" : path.endsWith(".png") ? "image/png" : "text/plain";
			}
			else
				return null;
			return new WebResourceResponse(mime, "utf-8", in);
		}
		catch(Exception e)
		{
			Log.print("diorama: can't serve " + path + ": " + e);
			return null;
		}
	}

	public void setVisible(boolean visible)
	{
		if(mVisible == visible)
			return;
		mVisible = visible;
		mWeb.setVisibility(visible ? View.VISIBLE : View.GONE);
		if(visible)
		{
			mWeb.onResume();
			mFullSync = true;
			queueFlush();
		}
		else
			mWeb.onPause();
	}

	public boolean isVisible()
	{
		return mVisible;
	}

	public void setFilters(boolean on)
	{
		if(mFilters != on)
		{
			mFilters = on;
			queueFlush();
		}
	}

	public void clear()
	{
		for(int y = 0; y < mTile.length; y++)
			for(int x = 0; x < mTile[y].length; x++)
			{
				mTile[y][x] = -1;
				mSpecial[y][x] = 0;
			}
		mPending.setLength(0);
		mFullSync = true;
		queueFlush();
	}

	public void printTile(int x, int y, int tile, int special)
	{
		if(y < 0 || y >= mTile.length || x < 0 || x >= mTile[y].length)
			return;
		if(mTile[y][x] == tile && mSpecial[y][x] == special)
			return;
		mTile[y][x] = tile;
		mSpecial[y][x] = special;
		if(!mFullSync)
			mPending.append(x).append(',').append(y).append(',').append(tile).append(',').append(special).append(';');
		queueFlush();
	}

	public void setPlayer(int x, int y)
	{
		if(mPlayerX != x || mPlayerY != y)
		{
			mPlayerX = x;
			mPlayerY = y;
			queueFlush();
		}
	}

	public void setCursor(int x, int y, boolean on)
	{
		if(mCursorX != x || mCursorY != y || mCursorOn != on)
		{
			mCursorX = x;
			mCursorY = y;
			mCursorOn = on;
			queueFlush();
		}
	}

	private void queueFlush()
	{
		if(mFlushQueued || mWeb == null)
			return;
		mFlushQueued = true;
		mWeb.postOnAnimation(new Runnable()
		{
			@Override
			public void run()
			{
				mFlushQueued = false;
				flush();
			}
		});
	}

	private void flush()
	{
		if(!mReady || !mVisible)
			return;
		StringBuilder js = new StringBuilder(256);
		if(mFullSync)
		{
			mFullSync = false;
			mPending.setLength(0);
			StringBuilder all = new StringBuilder(mTile.length * mTile[0].length * 8);
			for(int y = 0; y < mTile.length; y++)
				for(int x = 0; x < mTile[y].length; x++)
					all.append(mTile[y][x]).append(',').append(mSpecial[y][x]).append(';');
			js.append("D.full('").append(all).append("');");
		}
		else if(mPending.length() > 0)
		{
			js.append("D.put('").append(mPending).append("');");
			mPending.setLength(0);
		}
		js.append("D.state(").append(mPlayerX).append(',').append(mPlayerY).append(',')
				.append(mCursorX).append(',').append(mCursorY).append(',').append(mCursorOn ? 1 : 0).append(',')
				.append(mFilters ? 1 : 0).append(");");
		mWeb.evaluateJavascript(js.toString(), null);
	}

	private class Bridge
	{
		@JavascriptInterface
		public void ready()
		{
			mWeb.post(new Runnable()
			{
				@Override
				public void run()
				{
					mReady = true;
					mFullSync = true;
					queueFlush();
				}
			});
		}

		@JavascriptInterface
		public void tap(final int x, final int y, final boolean bLongPress)
		{
			mWeb.post(new Runnable()
			{
				@Override
				public void run()
				{
					mListener.onDioramaTap(x, y, bLongPress);
				}
			});
		}

		@JavascriptInterface
		public void action(final int x, final int y, final String keys)
		{
			mWeb.post(new Runnable()
			{
				@Override
				public void run()
				{
					mListener.onDioramaAction(x, y, keys);
				}
			});
		}

		@JavascriptInterface
		public void ui(final String name)
		{
			mWeb.post(new Runnable()
			{
				@Override
				public void run()
				{
					mListener.onDioramaUi(name);
				}
			});
		}

		@JavascriptInterface
		public void log(String msg)
		{
			Log.print("diorama: " + msg);
		}
	}
}
