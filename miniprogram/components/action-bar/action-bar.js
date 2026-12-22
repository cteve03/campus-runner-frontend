Component({
  properties: {
    actions: {
      type: Array,
      value: []
    },
    orderId: {
      type: String,
      value: ''
    }
  },

  methods: {
    onTap: function (event) {
      const key = event.currentTarget.dataset.key;
      if (!key) return;
      this.triggerEvent('action', {
        key: key,
        id: this.data.orderId
      });
    }
  }
});
